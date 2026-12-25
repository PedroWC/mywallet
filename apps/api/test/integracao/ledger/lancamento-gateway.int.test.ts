import { describe, expect, test } from 'bun:test';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import type { LancamentoGateway } from '../../../src/modules/ledger/application/lancamento-gateway';
import { criarModuloLedger } from '../../../src/modules/ledger/composicao';
import { criarConsultaCadastros } from '../../../src/modules/registry/application/consulta-cadastros';
import { criarRepositoriosRegistry } from '../../../src/modules/registry/infra/repositorios-postgres';
import {
  type ErroDeNegocio,
  ok,
  type Result,
  relogioDoSistema,
  VALOR_MAXIMO_CENTAVOS,
} from '../../../src/shared-kernel';
import { cadastrosBasicos, inserirLancamentoDireto } from '../../support/lancamentos';
import { consultar as consultarNoPool, executar, inserir, obterBancoDeTeste } from '../../support/postgres';
import { criarUsuarioDeTeste } from '../../support/usuarios';

/** HU-20, RN-FAT-04, RN-FAT-15, RN-ISO-01..03: porta do ledger para a conferência de fatura. */
async function comGateway<T>(usuarioId: number, fn: (g: LancamentoGateway) => Promise<T>): Promise<T> {
  const { pool } = await obterBancoDeTeste();
  const modulo = criarModuloLedger({
    pool,
    relogio: relogioDoSistema(),
    consultaCadastros: (cx, id) => criarConsultaCadastros(criarRepositoriosRegistry(cx, id)),
  });
  const r = await new UnitOfWorkPostgres(pool).executar(async (cx) =>
    ok(await fn(modulo.lancamentoGateway(cx, usuarioId))),
  );
  return (r as Extract<Result<T>, { ok: true }>).valor;
}

async function cenario() {
  const { pool } = await obterBancoDeTeste();
  const u = await criarUsuarioDeTeste(pool);
  const c = await cadastrosBasicos(pool, u.id);
  return { pool, u, c };
}

type Linha = {
  CONFERIDO: number;
  CONFERIDO_EM: Date | null;
  A_CONFIRMAR: number;
  COMPETENCIA_MANUAL: number;
  VALOR: number;
  COMP: string;
  DATA: string;
};
async function consultar<T extends object>(texto: string, binds: Record<string, unknown> = {}) {
  const { pool } = await obterBancoDeTeste();
  return consultarNoPool<T>(pool, texto, binds);
}

/** Parcela `numero/total` do meio crédito, por SQL direto. */
async function inserirParcela(
  pool: Awaited<ReturnType<typeof obterBancoDeTeste>>['pool'],
  usuarioId: number,
  c: Awaited<ReturnType<typeof cenario>>['c'],
  o: { numero: number; total: number; data: string },
): Promise<number> {
  const parcelamentoId = await inserir(
    pool,
    `INSERT INTO parcelamento (usuario_id, descricao, estabelecimento, valor_parcela, total_parcelas,
       data_compra, primeira_competencia, meio_pagamento_id, responsavel_id)
     VALUES (:u, 'Geladeira', 'Loja', 100, :total, TO_DATE('2026-11-08', 'YYYY-MM-DD'),
       TO_DATE('2026-11-01', 'YYYY-MM-DD'), :meio, :resp)`,
    { u: usuarioId, total: o.total, meio: c.creditoId, resp: c.titularId },
  );
  return inserir(
    pool,
    `INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, estabelecimento,
       estabelecimento_normalizado, valor, meio_pagamento_id, responsavel_id, parcelamento_id, parcela_numero)
     VALUES (:u, 'DESPESA', TO_DATE(:data, 'YYYY-MM-DD'), TO_DATE('2026-12-01', 'YYYY-MM-DD'), 'Loja', 'loja',
       1, :meio, :resp, :parc, :num)`,
    {
      u: usuarioId,
      data: o.data,
      meio: c.creditoId,
      resp: c.titularId,
      parc: parcelamentoId,
      num: o.numero,
    },
  );
}

const linha = async (id: number) =>
  (
    await consultar<Linha>(
      `SELECT conferido, conferido_em, a_confirmar, competencia_manual, valor,
         TO_CHAR(competencia, 'YYYY-MM-DD') AS comp, TO_CHAR(data_lancamento, 'YYYY-MM-DD') AS data
       FROM lancamento WHERE id = :id`,
      { id },
    )
  )[0] as Linha;

describe('LancamentoGateway (PostgreSQL)', () => {
  test('RN-FAT-04: troca de responsável em andamento não some com o candidato travado', async () => {
    const { pool, u, c } = await cenario();
    const outroResponsavel = await inserir(
      pool,
      'INSERT INTO responsavel (usuario_id, nome) VALUES (:u, :n)',
      { u: u.id, n: 'Outra pessoa' },
    );
    const id = await inserirLancamentoDireto(pool, u.id, {
      meioId: c.creditoId,
      responsavelId: c.titularId,
      data: '2026-12-05',
    });
    const edicao = await pool.connect();
    try {
      await edicao.query('BEGIN');
      await executar(edicao, 'UPDATE lancamento SET responsavel_id = :r WHERE id = :id', {
        r: outroResponsavel,
        id,
      });
      // As duas leituras travadas esperam a edição terminar.
      const candidatos = comGateway(u.id, (g) => g.candidatos(c.creditoId, '2026-12', { travar: true }));
      const um = comGateway(u.id, (g) => g.buscar(id, { travar: true }));
      await Bun.sleep(300);
      await edicao.query('COMMIT');
      expect((await candidatos).map((x) => [x.id, x.responsavelId])).toEqual([[id, outroResponsavel]]);
      expect((await um)?.responsavelId).toBe(outroResponsavel);
    } finally {
      edicao.release();
    }
  });

  test('RN-FAT-04 / RN-ISO-01: totaisDasFaturas soma por fatura, respeita o vínculo e ignora outro usuário', async () => {
    const { pool, u, c } = await cenario();
    const outro = await cenario();
    const base = { meioId: c.creditoId, responsavelId: c.titularId };
    await inserirLancamentoDireto(pool, u.id, { ...base, data: '2026-12-05', valor: 12345 });
    await inserirLancamentoDireto(pool, u.id, { ...base, tipo: 'ESTORNO', data: '2026-12-06', valor: 45 });
    const daUm = await inserirLancamentoDireto(pool, u.id, { ...base, data: '2026-12-07', valor: 700 });
    const daDois = await inserirLancamentoDireto(pool, u.id, { ...base, data: '2026-12-08', valor: 9000 });
    const faturas = [
      { id: 1, meioId: c.creditoId, competencia: '2026-12' },
      { id: 2, meioId: c.creditoId, competencia: '2026-10' },
    ];
    const vinculos = [
      { lancamentoId: daUm, faturaId: 1 },
      { lancamentoId: daDois, faturaId: 2 },
    ];
    // O de 9000 está vinculado à fatura 2: não conta na 1; e a 2, sem lançamento na competência, fica fora.
    expect([...(await comGateway(u.id, (g) => g.totaisDasFaturas(faturas, vinculos)))]).toEqual([
      [1, 12345 - 45 + 700],
    ]);
    // Mesmos ids de fatura e de meio, pedidos por outro usuário: nada.
    expect((await comGateway(outro.u.id, (g) => g.totaisDasFaturas(faturas, vinculos))).size).toBe(0);
  });

  test('HU-20 / RN-FAT-04: candidatos traz DESPESA e ESTORNO do meio na competência, com parcelaTotal, e nada de fora', async () => {
    const { pool, u, c } = await cenario();
    const outro = await cenario();
    const d = await inserirLancamentoDireto(pool, u.id, {
      meioId: c.creditoId,
      responsavelId: c.titularId,
      data: '2026-12-05',
      valor: 12345,
      estabelecimento: 'Comper',
    });
    const e = await inserirLancamentoDireto(pool, u.id, {
      tipo: 'ESTORNO',
      meioId: c.creditoId,
      responsavelId: c.titularId,
      data: '2026-12-07',
      valor: 500,
      conferido: true,
    });
    await inserirLancamentoDireto(pool, u.id, {
      tipo: 'RECEITA',
      meioId: c.creditoId,
      responsavelId: c.titularId,
      data: '2026-12-06',
    });
    await inserirLancamentoDireto(pool, u.id, {
      meioId: c.contaPropriaId,
      responsavelId: c.titularId,
      data: '2026-12-06',
    });
    await inserirLancamentoDireto(pool, u.id, {
      meioId: c.creditoId,
      responsavelId: c.titularId,
      data: '2026-11-05',
    });
    await inserirLancamentoDireto(pool, outro.u.id, {
      meioId: outro.c.creditoId,
      responsavelId: outro.c.titularId,
      data: '2026-12-05',
    });
    // Parcela 2/4 (parcelaTotal vem do parcelamento).
    const p = await inserirParcela(pool, u.id, c, { numero: 2, total: 4, data: '2026-12-08' });

    const lista = await comGateway(u.id, (g) => g.candidatos(c.creditoId, '2026-12'));
    expect(lista.map((x) => x.id)).toEqual([d, e, p]);
    expect(lista[0]).toMatchObject({
      data: '2026-12-05',
      estabelecimento: 'Comper',
      valor: 12345,
      tipo: 'DESPESA',
      parcelaTotal: null,
      responsavelNome: 'Titular',
      conferido: false,
    });
    expect(lista[1]).toMatchObject({ tipo: 'ESTORNO', valor: 500, conferido: true });
    expect(lista[2]).toMatchObject({ parcelaNumero: 2, parcelaTotal: 4 });

    expect(await comGateway(outro.u.id, (g) => g.candidatos(c.creditoId, '2026-12'))).toEqual([]);
  });

  test('RN-ISO-03: buscar de lançamento alheio devolve null; do próprio traz meio e competência', async () => {
    const { pool, u, c } = await cenario();
    const outro = await cenario();
    const id = await inserirLancamentoDireto(pool, u.id, { meioId: c.creditoId, responsavelId: c.titularId });
    expect(await comGateway(outro.u.id, (g) => g.buscar(id))).toBeNull();
    expect(await comGateway(u.id, (g) => g.buscar(id))).toMatchObject({
      id,
      meioPagamentoId: c.creditoId,
      competencia: '2026-12',
    });
  });

  test('HU-20: marcarConferido grava conferido e conferido_em; false limpa; alheio é ignorado', async () => {
    const { pool, u, c } = await cenario();
    const outro = await cenario();
    const id = await inserirLancamentoDireto(pool, u.id, { meioId: c.creditoId, responsavelId: c.titularId });
    await comGateway(outro.u.id, (g) => g.marcarConferido([id], true));
    expect((await linha(id)).CONFERIDO).toBe(0);
    await comGateway(u.id, (g) => g.marcarConferido([id], true));
    const marcado = await linha(id);
    expect(marcado.CONFERIDO).toBe(1);
    expect(marcado.CONFERIDO_EM).not.toBeNull();
    await comGateway(u.id, (g) => g.marcarConferido([id], false));
    const limpo = await linha(id);
    expect(limpo.CONFERIDO).toBe(0);
    expect(limpo.CONFERIDO_EM).toBeNull();
  });

  test('RN-FAT-15: ajustarAoItem grava valor e data, mantém a competência, recalcula manual e confere; alheio é ignorado', async () => {
    const { pool, u, c } = await cenario();
    const outro = await cenario();
    const id = await inserirLancamentoDireto(pool, u.id, {
      meioId: c.creditoId,
      responsavelId: c.titularId,
      data: '2026-12-05',
      valor: 1000,
      aConfirmar: true,
    });
    await comGateway(outro.u.id, (g) => g.ajustarAoItem(id, { valor: 1, data: '2026-12-01' }));
    expect((await linha(id)).VALOR).toBe(10);

    await comGateway(u.id, (g) => g.ajustarAoItem(id, { valor: 1250, data: '2026-12-09' }));
    const a = await linha(id);
    expect(a).toMatchObject({
      VALOR: 12.5,
      DATA: '2026-12-09',
      COMP: '2026-12-01',
      CONFERIDO: 1,
      A_CONFIRMAR: 0,
    });
    expect(a.COMPETENCIA_MANUAL).toBe(0);
    expect(a.CONFERIDO_EM).not.toBeNull();

    // Data após o fechamento (dia 10) naturalmente cairia em janeiro: a competência fica e vira manual.
    await comGateway(u.id, (g) => g.ajustarAoItem(id, { data: '2026-12-20' }));
    const b = await linha(id);
    expect(b).toMatchObject({ VALOR: 12.5, DATA: '2026-12-20', COMP: '2026-12-01', COMPETENCIA_MANUAL: 1 });
  });

  test('HU-20 #2: criarDoItem cria lançamento conferido na competência pedida, com competência manual coerente', async () => {
    const { u, c } = await cenario();
    const base = {
      tipo: 'DESPESA' as const,
      data: '2026-12-20',
      valor: 4590,
      estabelecimento: '  Padaria  do Zé ',
      observacao: null,
      meioPagamentoId: c.creditoId,
      competencia: '2026-12',
      responsavelId: c.titularId,
      categoriaId: c.mercadoId,
    };
    const r = await comGateway(u.id, (g) => g.criarDoItem(base));
    expect(r.ok).toBe(true);
    const id = (r as Extract<typeof r, { ok: true }>).valor;
    const l = await comGateway(u.id, (g) => g.buscar(id));
    expect(l).toMatchObject({ conferido: true, valor: 4590, competencia: '2026-12', tipo: 'DESPESA' });
    // 20/12 após o fechamento cairia em 2027-01; competência pedida é 2026-12, logo manual.
    expect((await linha(id)).COMPETENCIA_MANUAL).toBe(1);
    expect((await linha(id)).CONFERIDO_EM).not.toBeNull();

    const natural = await comGateway(u.id, (g) => g.criarDoItem({ ...base, data: '2026-12-03' }));
    const idNatural = (natural as Extract<typeof natural, { ok: true }>).valor;
    expect((await linha(idNatural)).COMPETENCIA_MANUAL).toBe(0);
  });

  test('RN-LAN: estabelecimento que normaliza para vazio é recusado', async () => {
    const { u, c } = await cenario();
    const r = await comGateway(u.id, (g) =>
      g.criarDoItem({
        tipo: 'DESPESA',
        data: '2026-12-03',
        valor: 100,
        estabelecimento: ' - ? ',
        observacao: null,
        meioPagamentoId: c.creditoId,
        competencia: '2026-12',
        responsavelId: c.titularId,
        categoriaId: null,
      }),
    );
    expect(r.ok).toBe(false);
    expect((r as { erro: ErroDeNegocio }).erro.code).toBe('ENTRADA_INVALIDA');
  });

  test('RN-ISO-02 / RN-CAD-05: criarDoItem com responsável alheio é 404; com categoria inativa, CADASTRO_INATIVO', async () => {
    const { pool, u, c } = await cenario();
    const outro = await cenario();
    const base = {
      tipo: 'DESPESA' as const,
      data: '2026-12-03',
      valor: 100,
      estabelecimento: 'Loja',
      observacao: null,
      meioPagamentoId: c.creditoId,
      competencia: '2026-12',
      responsavelId: c.titularId,
      categoriaId: c.mercadoId,
    };
    const alheio = await comGateway(u.id, (g) =>
      g.criarDoItem({ ...base, responsavelId: outro.c.titularId }),
    );
    expect(alheio.ok).toBe(false);
    expect((alheio as { erro: ErroDeNegocio }).erro.code).toBe('RECURSO_NAO_ENCONTRADO');

    await executar(pool, 'UPDATE categoria SET ativa = false WHERE id = :id', { id: c.mercadoId });
    const inativa = await comGateway(u.id, (g) => g.criarDoItem(base));
    expect(inativa.ok).toBe(false);
    expect((inativa as { erro: ErroDeNegocio }).erro.code).toBe('CADASTRO_INATIVO');
    const [n] = await consultar<{ N: number }>('SELECT COUNT(*) AS n FROM lancamento WHERE usuario_id = :u', {
      u: u.id,
    });
    expect(n?.N).toBe(0);
  });

  test('RN-LAN-01/10: criarDoItem recusa valor 0, 1.5 e acima do máximo e data muito futura, sem inserir', async () => {
    const { u, c } = await cenario();
    const base = {
      tipo: 'DESPESA' as const,
      data: '2026-12-03',
      valor: 100,
      estabelecimento: 'Loja',
      observacao: null,
      meioPagamentoId: c.creditoId,
      competencia: '2026-12',
      responsavelId: c.titularId,
      categoriaId: null,
    };
    for (const valor of [0, 1.5, VALOR_MAXIMO_CENTAVOS + 1]) {
      const r = await comGateway(u.id, (g) => g.criarDoItem({ ...base, valor }));
      expect((r as { erro: ErroDeNegocio }).erro.code).toBe('VALOR_INVALIDO');
    }
    const futura = await comGateway(u.id, (g) => g.criarDoItem({ ...base, data: '2099-01-01' }));
    expect((futura as { erro: ErroDeNegocio }).erro.code).toBe('DATA_MUITO_FUTURA');
    const comp = await comGateway(u.id, (g) => g.criarDoItem({ ...base, competencia: '2026-13' }));
    expect((comp as { erro: ErroDeNegocio }).erro.code).toBe('ENTRADA_INVALIDA');
    const [n] = await consultar<{ N: number }>('SELECT COUNT(*) AS n FROM lancamento WHERE usuario_id = :u', {
      u: u.id,
    });
    expect(n?.N).toBe(0);
  });

  test('RN-FAT-15: ajustarAoItem recusa valor negativo/0 e data muito futura, sem gravar', async () => {
    const { pool, u, c } = await cenario();
    const id = await inserirLancamentoDireto(pool, u.id, {
      meioId: c.creditoId,
      responsavelId: c.titularId,
      valor: 1000,
    });
    for (const valor of [-500, 0]) {
      const r = await comGateway(u.id, (g) => g.ajustarAoItem(id, { valor }));
      expect((r as { erro: ErroDeNegocio }).erro.code).toBe('VALOR_INVALIDO');
    }
    const f = await comGateway(u.id, (g) => g.ajustarAoItem(id, { data: '2099-01-01' }));
    expect((f as { erro: ErroDeNegocio }).erro.code).toBe('DATA_MUITO_FUTURA');
    expect(await linha(id)).toMatchObject({ VALOR: 10, CONFERIDO: 0 });
  });

  test('marcarConferido ignora lançamentos que não são DESPESA nem ESTORNO', async () => {
    const { pool, u, c } = await cenario();
    const id = await inserirLancamentoDireto(pool, u.id, {
      tipo: 'RECEITA',
      meioId: c.creditoId,
      responsavelId: c.titularId,
    });
    await comGateway(u.id, (g) => g.marcarConferido([id], true));
    expect((await linha(id)).CONFERIDO).toBe(0);
  });
});
