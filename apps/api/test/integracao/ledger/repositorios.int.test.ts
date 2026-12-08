import { describe, expect, test } from 'bun:test';
import { UnitOfWorkOracle } from '../../../src/infra/oracle/unit-of-work';
import type { DadosLancamento } from '../../../src/modules/ledger/domain/lancamento';
import type { RepositoriosLedger } from '../../../src/modules/ledger/domain/repositorios';
import { criarRepositoriosLedger } from '../../../src/modules/ledger/infra/repositorios-oracle';
import { Competencia, ok, type Result } from '../../../src/shared-kernel';
import { cadastrosBasicos, inserirLancamentoDireto } from '../../support/lancamentos';
import { consultar, obterOracleDeTeste } from '../../support/oracle';
import { criarUsuarioDeTeste } from '../../support/usuarios';

/** Uma UoW (transação) por chamada, como nos casos de uso. */
async function uow<T>(usuarioId: number, fn: (r: RepositoriosLedger) => Promise<T>): Promise<T> {
  const { pool } = await obterOracleDeTeste();
  const r = await new UnitOfWorkOracle(pool).executar(async (cx) =>
    ok(await fn(criarRepositoriosLedger(cx, usuarioId))),
  );
  return (r as Extract<Result<T>, { ok: true }>).valor;
}

async function cenario() {
  const { pool } = await obterOracleDeTeste();
  const u = await criarUsuarioDeTeste(pool);
  const c = await cadastrosBasicos(pool, u.id);
  const base = { meioId: c.contaPropriaId, responsavelId: c.titularId };
  return { pool, u, c, base };
}

const dados = (
  o: Partial<DadosLancamento> & { meioPagamentoId: number; responsavelId: number },
): DadosLancamento => ({
  tipo: 'DESPESA',
  data: '2026-12-10',
  competencia: Competencia.de(2026, 12),
  competenciaManual: false,
  estabelecimento: 'Padaria',
  estabelecimentoNormalizado: 'padaria',
  observacao: null,
  valor: 1234,
  categoriaId: null,
  pagoComReserva: false,
  aConfirmar: false,
  conferido: false,
  conferidoEm: null,
  parcelamentoId: null,
  ...o,
});

describe('repositório de lançamentos (RF-LAN-01..05)', () => {
  test('inserir, buscar, atualizar, excluir (round-trip de dinheiro, datas e flags)', async () => {
    const { u, c } = await cenario();
    const id = await uow(u.id, (r) =>
      r.lancamentos.inserir(
        dados({
          meioPagamentoId: c.creditoId,
          responsavelId: c.titularId,
          categoriaId: c.mercadoId,
          valor: 10005,
        }),
      ),
    );
    const v = await uow(u.id, (r) => r.lancamentos.buscar(id));
    expect(v?.valor).toBe(10005);
    expect(v?.data).toBe('2026-12-10');
    expect(v?.competencia.toString()).toBe('2026-12');
    expect(v?.meioNome).toBe('Crédito');
    expect(v?.responsavelTitular).toBe(true);
    expect(v?.categoriaNome).toBe('Mercado');
    expect(v?.conferidoEm).toBeNull();

    const em = new Date('2026-12-11T12:00:00Z');
    await uow(u.id, async (r) => {
      const atual = await r.lancamentos.buscarParaAtualizar(id);
      expect(atual?.id).toBe(id);
      await r.lancamentos.atualizar(
        id,
        dados({
          meioPagamentoId: c.creditoId,
          responsavelId: c.titularId,
          valor: 500,
          conferido: true,
          conferidoEm: em,
        }),
      );
    });
    const v2 = await uow(u.id, (r) => r.lancamentos.buscar(id));
    expect(v2?.valor).toBe(500);
    expect(v2?.conferido).toBe(true);
    expect(v2?.conferidoEm?.toISOString()).toBe(em.toISOString());
    expect(v2?.categoriaNome).toBeNull();

    await uow(u.id, (r) => r.lancamentos.excluir(id));
    expect(await uow(u.id, (r) => r.lancamentos.buscar(id))).toBeNull();
  });

  test('listar: totais, filtros e paginação', async () => {
    const { pool, u, c, base } = await cenario();
    const ins = (p: Parameters<typeof inserirLancamentoDireto>[2]) => inserirLancamentoDireto(pool, u.id, p);
    await ins({ ...base, tipo: 'DESPESA', valor: 10000, estabelecimento: 'Pizza com Ana', conferido: true });
    await ins({ ...base, tipo: 'APORTE_RESERVA', valor: 2000, categoriaId: c.mercadoId });
    await ins({ ...base, tipo: 'RECEITA', valor: 5000 });
    await ins({ ...base, tipo: 'ESTORNO', valor: 1000 });
    await ins({ ...base, tipo: 'DESPESA', valor: 999, data: '2026-11-05' });
    const dez = { competencia: Competencia.de(2026, 12) };
    const pg = { pagina: 1, tamanho: 50 };

    const todos = await uow(u.id, (r) => r.lancamentos.listar(dez, pg));
    expect([todos.total, todos.saidas, todos.entradas]).toEqual([4, 12000, 6000]);

    expect(
      (await uow(u.id, (r) => r.lancamentos.listar({ ...dez, tipo: 'DESPESA' }, pg))).itens,
    ).toHaveLength(1);
    const sem = await uow(u.id, (r) => r.lancamentos.listar({ ...dez, semCategoria: true }, pg));
    expect(sem.total).toBe(3);
    expect(sem.itens.every((i) => i.categoriaId === null)).toBe(true);
    const txt = await uow(u.id, (r) => r.lancamentos.listar({ texto: 'pizza' }, pg));
    expect(txt.itens.map((i) => i.estabelecimento)).toEqual(['Pizza com Ana']);
    const conf = await uow(u.id, (r) => r.lancamentos.listar({ ...dez, conferido: true }, pg));
    expect(conf.total).toBe(1);
    const porMeio = await uow(u.id, (r) => r.lancamentos.listar({ meioId: c.creditoId }, pg));
    expect(porMeio.total).toBe(0);
    expect(porMeio.saidas).toBe(0);

    const todosIds = (await uow(u.id, (r) => r.lancamentos.listar(dez, pg))).itens.map((i) => i.id);
    expect(todosIds).toEqual([...todosIds].sort((a, b) => b - a)); // mesma data: id DESC
    const p2 = await uow(u.id, (r) => r.lancamentos.listar({}, { pagina: 2, tamanho: 3 }));
    expect(p2.total).toBe(5);
    expect(p2.itens).toHaveLength(2);
    expect(p2.itens.at(-1)?.data).toBe('2026-11-05');
  });

  test('Review Focus 4: buscarDuplicados ignora espaços/caixa gravados e exclui o próprio', async () => {
    const { pool, u, base } = await cenario();
    const id = await inserirLancamentoDireto(pool, u.id, {
      ...base,
      data: '2026-12-02',
      valor: 4590,
      estabelecimento: 'COMPER ',
    });
    // a normalização gravada pelo helper vem aparada; grava o caso 'COMPER ' bruto
    await consultar(pool, `UPDATE lancamento SET estabelecimento_normalizado = 'comper' WHERE id = :id`, {
      id,
    });
    const criterio = { data: '2026-12-02', valor: 4590, estabelecimentoNormalizado: 'comper' };
    const achados = await uow(u.id, (r) => r.lancamentos.buscarDuplicados(criterio));
    expect(achados.map((a) => a.id)).toEqual([id]);
    expect(await uow(u.id, (r) => r.lancamentos.buscarDuplicados({ ...criterio, excetoId: id }))).toEqual([]);
  });

  test('sugerir: mais recente por estabelecimento; inativos viram null', async () => {
    const { pool, u, c, base } = await cenario();
    const ins = (p: Parameters<typeof inserirLancamentoDireto>[2]) => inserirLancamentoDireto(pool, u.id, p);
    await ins({ ...base, estabelecimento: 'Comper', data: '2026-11-01' });
    await ins({ ...base, estabelecimento: 'Comper', data: '2026-12-01', categoriaId: c.mercadoId });
    await ins({ ...base, estabelecimento: 'Compra online', data: '2026-10-01' });
    await ins({ ...base, estabelecimento: 'Outro', data: '2026-12-05' });

    const s = await uow(u.id, (r) => r.lancamentos.sugerir('comp', 5));
    expect(s.map((x) => x.estabelecimento)).toEqual(['Comper', 'Compra online']);
    expect(s[0]?.categoriaId).toBe(c.mercadoId);
    expect(s[0]?.meioPagamentoId).toBe(c.contaPropriaId);

    await consultar(pool, 'UPDATE categoria SET ativa = 0 WHERE id = :id', { id: c.mercadoId });
    const s2 = await uow(u.id, (r) => r.lancamentos.sugerir('comp', 5));
    expect(s2[0]?.categoriaId).toBeNull();
    expect(await uow(u.id, (r) => r.lancamentos.sugerir('comp', 1))).toHaveLength(1);
  });

  test('ultimoMeioAtivoUsado ignora meio inativo', async () => {
    const { pool, u, c } = await cenario();
    expect(await uow(u.id, (r) => r.lancamentos.ultimoMeioAtivoUsado())).toBeNull();
    await inserirLancamentoDireto(pool, u.id, {
      meioId: c.contaPropriaId,
      responsavelId: c.titularId,
      data: '2026-12-01',
    });
    await inserirLancamentoDireto(pool, u.id, {
      meioId: c.creditoId,
      responsavelId: c.titularId,
      data: '2026-12-02',
    });
    expect(await uow(u.id, (r) => r.lancamentos.ultimoMeioAtivoUsado())).toBe(c.creditoId);
    await consultar(pool, 'UPDATE meio_pagamento SET ativo = 0 WHERE id = :id', { id: c.creditoId });
    expect(await uow(u.id, (r) => r.lancamentos.ultimoMeioAtivoUsado())).toBe(c.contaPropriaId);
  });

  test('RN-ISO-01: outro usuário não vê nem altera lançamentos', async () => {
    const { pool, u, c, base } = await cenario();
    const b = await criarUsuarioDeTeste(pool);
    const id = await inserirLancamentoDireto(pool, u.id, { ...base, estabelecimento: 'Segredo' });
    expect(await uow(b.id, (r) => r.lancamentos.buscar(id))).toBeNull();
    expect(await uow(b.id, (r) => r.lancamentos.buscarParaAtualizar(id))).toBeNull();
    expect((await uow(b.id, (r) => r.lancamentos.listar({}, { pagina: 1, tamanho: 50 }))).total).toBe(0);
    expect(await uow(b.id, (r) => r.lancamentos.sugerir('seg', 5))).toEqual([]);
    await uow(b.id, (r) => r.lancamentos.excluir(id));
    expect(await uow(u.id, (r) => r.lancamentos.buscar(id))).not.toBeNull();
    expect(c.titularId).toBeGreaterThan(0);
  });
});

describe('repositório de idempotência (RNF-21, UC-06 E2)', () => {
  test('reservar, repetir com outro hash, vincular; outro usuário reserva a mesma chave (RN-ISO-01)', async () => {
    const { pool, u, base } = await cenario();
    const b = await criarUsuarioDeTeste(pool);
    const h = 'a'.repeat(64);
    expect(await uow(u.id, (r) => r.idempotencia.reservar('chave-1234', h))).toEqual({ reservada: true });
    expect(await uow(u.id, (r) => r.idempotencia.reservar('chave-1234', 'b'.repeat(64)))).toEqual({
      reservada: false,
      hash: h,
      lancamentoId: null,
    });
    const lid = await inserirLancamentoDireto(pool, u.id, base);
    await uow(u.id, (r) => r.idempotencia.vincular('chave-1234', lid));
    expect(await uow(u.id, (r) => r.idempotencia.reservar('chave-1234', h))).toEqual({
      reservada: false,
      hash: h,
      lancamentoId: lid,
    });
    expect(await uow(b.id, (r) => r.idempotencia.reservar('chave-1234', h))).toEqual({ reservada: true });
  });

  test('reservas concorrentes da mesma chave: uma ganha, a outra espera e recebe o hash', async () => {
    const { u } = await cenario();
    const h = 'c'.repeat(64);
    const rs = await Promise.all([
      uow(u.id, (r) => r.idempotencia.reservar('chave-conc', h)),
      uow(u.id, (r) => r.idempotencia.reservar('chave-conc', h)),
    ]);
    expect(rs.filter((x) => x.reservada)).toHaveLength(1);
    expect(rs.find((x) => !x.reservada)).toMatchObject({ reservada: false, hash: h });
  });
});

describe('plano de execução (RNF-12)', () => {
  test('listar por competência usa ix_lanc_usuario_comp', async () => {
    const { pool, u, base } = await cenario();
    for (let i = 1; i <= 30; i++) {
      await inserirLancamentoDireto(pool, u.id, {
        ...base,
        data: `2026-${String((i % 12) + 1).padStart(2, '0')}-05`,
      });
    }
    const cx = await pool.getConnection();
    try {
      await cx.execute(`BEGIN DBMS_STATS.GATHER_TABLE_STATS(USER, 'LANCAMENTO'); END;`);
      await cx.execute(
        `EXPLAIN PLAN SET STATEMENT_ID = 'lst' FOR
         SELECT l.id FROM lancamento l
         WHERE l.usuario_id = :usuarioId AND l.competencia = TO_DATE(:comp, 'YYYY-MM-DD')
         ORDER BY l.data_lancamento DESC, l.id DESC`,
        { usuarioId: u.id, comp: '2026-12-01' },
      );
      const r = await cx.execute<{ P: string }>(
        `SELECT object_name AS p FROM plan_table WHERE statement_id = 'lst' AND object_name IS NOT NULL`,
      );
      const objetos = (r.rows ?? []).map((l) => l.P);
      console.log('EXPLAIN PLAN objetos:', objetos.join(', '));
      expect(objetos).toContain('IX_LANC_USUARIO_COMP');
    } finally {
      await cx.close();
    }
  });
});
