import { describe, expect, test } from 'bun:test';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { criarConsultaCadastros } from '../../../src/modules/registry/application/consulta-cadastros';
import type { RepositoriosRegistry } from '../../../src/modules/registry/domain/repositorios';
import { criarRepositoriosRegistry } from '../../../src/modules/registry/infra/repositorios-postgres';
import type { Result } from '../../../src/shared-kernel';
import { consultar, emTransacao, executar, obterBancoDeTeste } from '../../support/postgres';
import { criarUsuarioDeTeste } from '../../support/usuarios';

/** Uma UoW (transação) por chamada, como nos casos de uso. */
async function uow<T>(
  usuarioId: number,
  fn: (r: RepositoriosRegistry) => Promise<Result<T>>,
): Promise<Result<T>> {
  const { pool } = await obterBancoDeTeste();
  return new UnitOfWorkPostgres(pool).executar((cx) => fn(criarRepositoriosRegistry(cx, usuarioId)));
}
const valor = <T>(r: Result<T>): T => {
  if (!r.ok) throw r.erro;
  return r.valor;
};
const codigo = <T>(r: Result<T>) => (r.ok ? null : r.erro.code);

async function novoUsuario() {
  const { pool } = await obterBancoDeTeste();
  return criarUsuarioDeTeste(pool);
}

describe('schema (Task 4)', () => {
  test('schema_version registra a base e a tabela idempotencia existe', async () => {
    const { pool } = await obterBancoDeTeste();
    const v = await consultar<{ VERSAO: number }>(pool, 'SELECT versao FROM schema_version');
    expect(v.map((r) => r.VERSAO)).toEqual(expect.arrayContaining([1]));
    const [t] = await consultar<{ N: number }>(
      pool,
      "SELECT COUNT(*) AS n FROM information_schema.tables WHERE table_name = 'idempotencia'",
    );
    expect(t?.N).toBe(1);
  });
});

describe('repositórios do registry', () => {
  test('RN-CAD-03: nome duplicado sem diferença de caixa; outro usuário pode repetir', async () => {
    const a = await novoUsuario();
    const b = await novoUsuario();
    expect((await uow(a.id, async (r) => r.responsaveis.criar({ nome: 'Ana', titular: false }))).ok).toBe(
      true,
    );
    const dup = await uow(a.id, async (r) => r.responsaveis.criar({ nome: 'ana', titular: false }));
    expect(codigo(dup)).toBe('NOME_DUPLICADO');
    expect((await uow(b.id, async (r) => r.responsaveis.criar({ nome: 'Ana', titular: false }))).ok).toBe(
      true,
    );
  });

  test('RN-CAD-03: criações concorrentes do mesmo nome -> um ok, um NOME_DUPLICADO', async () => {
    const a = await novoUsuario();
    const criar = () =>
      uow(a.id, async (r) => r.categorias.criar({ nome: 'Moto', grupoOrcamento: null, combustivel: false }));
    const rs = await Promise.all([criar(), criar()]);
    expect(rs.filter((r) => r.ok)).toHaveLength(1);
    expect(rs.map(codigo).filter(Boolean)).toEqual(['NOME_DUPLICADO']);
  });

  test('RN-CAD-03: atualizar categoria para nome existente (caixa diferente) -> NOME_DUPLICADO', async () => {
    const a = await novoUsuario();
    valor(
      await uow(a.id, async (r) =>
        r.categorias.criar({ nome: 'Moto', grupoOrcamento: null, combustivel: false }),
      ),
    );
    const outra = valor(
      await uow(a.id, async (r) =>
        r.categorias.criar({ nome: 'Carro', grupoOrcamento: 'DESEJOS', combustivel: false }),
      ),
    );
    const r = await uow(a.id, async (rep) =>
      rep.categorias.atualizar(outra, { nome: 'MOTO', grupoOrcamento: null, combustivel: false }),
    );
    expect(codigo(r)).toBe('NOME_DUPLICADO');
  });

  test('RN-CAD-02: meio CREDITO guarda dias e emissor', async () => {
    const a = await novoUsuario();
    const id = valor(
      await uow(a.id, async (r) =>
        r.meios.criar({
          nome: 'Cartão C6',
          tipo: 'CREDITO',
          diaFechamento: 10,
          diaVencimento: 17,
          emissor: 'C6',
        }),
      ),
    );
    const { pool } = await obterBancoDeTeste();
    const cx = await pool.connect();
    try {
      const m = await criarRepositoriosRegistry(cx, a.id).meios.buscar(id);
      expect(m).toEqual({
        id,
        nome: 'Cartão C6',
        tipo: 'CREDITO',
        diaFechamento: 10,
        diaVencimento: 17,
        emissor: 'C6',
        ativo: true,
      });
    } finally {
      cx.release();
    }
  });

  test('RN-CAD-04: excluir com lançamento vinculado -> CADASTRO_EM_USO; sem vínculo -> ok', async () => {
    const a = await novoUsuario();
    const { catId, livreId, meioId, respId } = await (async () => {
      const catId = valor(
        await uow(a.id, async (r) =>
          r.categorias.criar({ nome: 'Mercado', grupoOrcamento: null, combustivel: false }),
        ),
      );
      const livreId = valor(
        await uow(a.id, async (r) =>
          r.categorias.criar({ nome: 'Livre', grupoOrcamento: null, combustivel: false }),
        ),
      );
      const meioId = valor(
        await uow(a.id, async (r) =>
          r.meios.criar({
            nome: 'Pix',
            tipo: 'PIX',
            diaFechamento: null,
            diaVencimento: null,
            emissor: null,
          }),
        ),
      );
      const respId = valor(
        await uow(a.id, async (r) => r.responsaveis.criar({ nome: 'Eu', titular: false })),
      );
      return { catId, livreId, meioId, respId };
    })();
    const { pool } = await obterBancoDeTeste();
    const cx = await pool.connect();
    try {
      await executar(
        cx,
        `INSERT INTO lancamento (usuario_id, tipo, estabelecimento, estabelecimento_normalizado,
           data_lancamento, competencia, valor, meio_pagamento_id, responsavel_id, categoria_id)
         VALUES (:u, 'DESPESA', 'X', 'X', TO_DATE('2026-01-10','YYYY-MM-DD'),
           TO_DATE('2026-01-01','YYYY-MM-DD'), 10, :m, :r, :c)`,
        { u: a.id, m: meioId, r: respId, c: catId },
      );
    } finally {
      cx.release();
    }
    expect(codigo(await uow(a.id, async (r) => r.categorias.excluir(catId)))).toBe('CADASTRO_EM_USO');
    expect(codigo(await uow(a.id, async (r) => r.meios.excluir(meioId)))).toBe('CADASTRO_EM_USO');
    expect(codigo(await uow(a.id, async (r) => r.responsaveis.excluir(respId)))).toBe('CADASTRO_EM_USO');
    const c2 = await pool.connect();
    try {
      expect(await criarRepositoriosRegistry(c2, a.id).categorias.buscar(catId)).not.toBeNull();
    } finally {
      c2.release();
    }
    expect((await uow(a.id, async (r) => r.categorias.excluir(livreId))).ok).toBe(true);
    const c3 = await pool.connect();
    try {
      expect(await criarRepositoriosRegistry(c3, a.id).categorias.buscar(livreId)).toBeNull();
    } finally {
      c3.release();
    }
  });

  test('RN-CAD-05: inativar some da listagem padrão e volta com incluirInativos', async () => {
    const a = await novoUsuario();
    const id = valor(
      await uow(a.id, async (r) =>
        r.categorias.criar({ nome: 'Lazer', grupoOrcamento: 'DESEJOS', combustivel: false }),
      ),
    );
    await uow(a.id, async (r) => {
      await r.categorias.definirAtivo(id, false);
      return { ok: true, valor: undefined } as Result<void>;
    });
    const { pool } = await obterBancoDeTeste();
    const cx = await pool.connect();
    try {
      const rep = criarRepositoriosRegistry(cx, a.id).categorias;
      expect((await rep.listar({ incluirInativos: false })).map((c) => c.id)).not.toContain(id);
      const todas = await rep.listar({ incluirInativos: true });
      expect(todas.find((c) => c.id === id)).toEqual({
        id,
        nome: 'Lazer',
        grupoOrcamento: 'DESEJOS',
        combustivel: false,
        ativo: false,
      });
    } finally {
      cx.release();
    }
  });

  test('RN-ISO-01: repositório de B não enxerga nem altera linhas de A', async () => {
    const a = await novoUsuario();
    const b = await novoUsuario();
    const id = valor(
      await uow(a.id, async (r) =>
        r.categorias.criar({ nome: 'Casa', grupoOrcamento: null, combustivel: false }),
      ),
    );
    const { pool } = await obterBancoDeTeste();
    await emTransacao(pool, async (cx) => {
      const repB = criarRepositoriosRegistry(cx, b.id).categorias;
      expect(await repB.buscar(id)).toBeNull();
      await repB.atualizar(id, { nome: 'Invadida', grupoOrcamento: null, combustivel: false });
      await repB.definirAtivo(id, false);
      await repB.excluir(id);
      expect(await criarRepositoriosRegistry(cx, a.id).categorias.buscar(id)).toEqual({
        id,
        nome: 'Casa',
        grupoOrcamento: null,
        combustivel: false,
        ativo: true,
      });
    });
  });

  test('parâmetros: padrão de usuário novo; salvar + obter', async () => {
    const a = await novoUsuario();
    const { pool } = await obterBancoDeTeste();
    const cx = await pool.connect();
    try {
      const rep = criarRepositoriosRegistry(cx, a.id).parametros;
      // O helper de teste fixa FIM_CICLO; aqui volta ao padrão do banco (RN-LAN-03: INICIO_CICLO).
      await cx.query('UPDATE parametro_usuario SET convencao_competencia = DEFAULT WHERE usuario_id = $1', [
        a.id,
      ]);
      expect(await rep.obter()).toEqual({
        toleranciaDias: 2,
        fuso: 'America/Campo_Grande',
        modoOrcamento: false,
        incluirTerceirosNoSaldo: false,
        usarLlm: false,
        convencaoCompetencia: 'INICIO_CICLO',
        tetoPorCategoria: false,
        pctNecessidades: 50,
        pctDesejos: 30,
        pctPoupanca: 20,
        lembrarFaturas: false,
        lembrarFixos: false,
      });
      const novo = {
        toleranciaDias: 5,
        fuso: 'America/Sao_Paulo',
        modoOrcamento: true,
        incluirTerceirosNoSaldo: true,
        usarLlm: true,
        convencaoCompetencia: 'FIM_CICLO' as const,
        tetoPorCategoria: true,
        pctNecessidades: 60,
        pctDesejos: 30,
        pctPoupanca: 10,
        lembrarFaturas: true,
        lembrarFixos: true,
      };
      await rep.salvar(novo);
      expect(await rep.obter()).toEqual(novo);
    } finally {
      cx.release();
    }
  });
});

describe('ConsultaCadastros (Fase 4, RF-FAT-01)', () => {
  test('meio devolve o emissor; responsaveis inclui titular e inativos, por nome', async () => {
    const a = await novoUsuario();
    const c6Id = valor(
      await uow(a.id, async (r) =>
        r.meios.criar({
          nome: 'Cartão C6',
          tipo: 'CREDITO',
          diaFechamento: 10,
          diaVencimento: 17,
          emissor: 'C6',
        }),
      ),
    );
    const contaId = valor(
      await uow(a.id, async (r) =>
        r.meios.criar({
          nome: 'Conta própria',
          tipo: 'DEBITO',
          diaFechamento: null,
          diaVencimento: null,
          emissor: null,
        }),
      ),
    );
    valor(await uow(a.id, async (r) => r.responsaveis.criar({ nome: 'Zeca', titular: true })));
    const anaId = valor(await uow(a.id, async (r) => r.responsaveis.criar({ nome: 'Ana', titular: false })));
    await uow(a.id, async (r) => {
      await r.responsaveis.definirAtivo(anaId, false);
      return { ok: true as const, valor: undefined };
    });
    const res = await uow(a.id, async (r) => {
      const c = criarConsultaCadastros(r);
      return {
        ok: true as const,
        valor: { c6: await c.meio(c6Id), conta: await c.meio(contaId), resp: await c.responsaveis() },
      };
    });
    const v = valor(res);
    expect(v.c6?.emissor).toBe('C6');
    expect(v.conta?.emissor).toBeNull();
    expect(v.resp.map((x) => [x.nome, x.titular, x.ativo])).toEqual([
      ['Ana', false, false],
      ['Zeca', true, true],
    ]);
  });
});
