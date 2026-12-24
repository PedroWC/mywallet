import { describe, expect, test } from 'bun:test';
import type { RelatorioAnualDto, ReservaDto, ResumoMesDto } from '@extrato/shared';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { DefinirMetaReserva } from '../../../src/modules/budget/application/definir-meta-reserva';
import { RepositorioMetasPostgres } from '../../../src/modules/budget/infra/meta-repositorio-postgres';
import { relogioFixo } from '../../../src/shared-kernel';
import { guardaDeTeste } from '../../support/guarda';
import { montarLedger } from '../../support/ledger-http';
import { consultar } from '../../support/postgres';
import { emitirAccessToken, errosDoApp, marcaDeErros } from '../../support/usuarios';

type Ledger = Awaited<ReturnType<typeof montarLedger>>;

const corpo = async <T>(res: Response) => (await res.json()) as T;

/** Relógio em 2026-12-15; o token é reemitido nesse instante (o do `montarLedger` expira antes). */
async function montar(): Promise<Ledger> {
  const l = await montarLedger();
  l.relogio.definir('2026-12-15T15:00:00Z');
  const token = await emitirAccessToken(l.u, l.relogio);
  // Um 500 falha mostrando o erro registrado pelo app (causa, não só o status).
  const pedir: Ledger['pedir'] = async (metodo, caminho, corpo) => {
    const antes = marcaDeErros();
    const res = await l.app.request(`/api/v1${caminho}`, {
      method: metodo,
      headers: {
        'X-Real-IP': '198.51.100.88',
        Authorization: `Bearer ${token}`,
        ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    });
    if (res.status === 500) throw new Error(`500 em ${metodo} ${caminho}: ${errosDoApp(antes)}`);
    return res;
  };
  return { ...l, pedir };
}

let seq = 0;
async function lancar(l: Ledger, dados: Record<string, unknown>): Promise<void> {
  seq += 1;
  const res = await l.pedir('POST', '/lancamentos', {
    estabelecimento: `Reserva ${seq}`,
    meioPagamentoId: l.contaPropria,
    responsavelId: l.titular,
    ...dados,
  });
  expect(res.status).toBe(201);
}

const aporte = (l: Ledger, valor: number, data: string) =>
  lancar(l, { tipo: 'APORTE_RESERVA', valor, data, competencia: data.slice(0, 7), meioPagamentoId: null });
const comReserva = (l: Ledger, valor: number, data: string) =>
  lancar(l, { valor, data, competencia: data.slice(0, 7), pagoComReserva: true, categoriaId: l.mercado });

async function reserva(l: Ledger): Promise<ReservaDto> {
  const res = await l.pedir('GET', '/reserva');
  expect(res.status).toBe(200);
  return corpo<ReservaDto>(res);
}

async function resumo(l: Ledger, comp: string): Promise<ResumoMesDto> {
  const res = await l.pedir('GET', `/mes/resumo?competencia=${comp}`);
  expect(res.status).toBe(200);
  return corpo<ResumoMesDto>(res);
}

const mes = (r: ReservaDto, c: string) => r.evolucao.find((m) => m.competencia === c);

async function anual(l: Ledger, ano = 2026): Promise<RelatorioAnualDto> {
  const res = await l.pedir('GET', `/relatorios/anual?ano=${ano}`);
  expect(res.status).toBe(200);
  return corpo<RelatorioAnualDto>(res);
}

async function terceiros(l: Ledger, incluir: boolean): Promise<void> {
  const atual = await corpo<Record<string, unknown>>(await l.pedir('GET', '/preferencias'));
  const res = await l.pedir('PUT', '/preferencias', { ...atual, incluirTerceirosNoSaldo: incluir });
  expect(res.status).toBe(200);
}

/** S-17 x S-18: a evolução da reserva e o relatório anual mostram as mesmas cifras, mês a mês. */
async function cruzarReservaEAnual(l: Ledger): Promise<void> {
  const r = await reserva(l);
  const a = await anual(l);
  expect(r.evolucao.map((m) => m.competencia)).toEqual(a.meses.map((m) => m.competencia));
  for (const [i, m] of r.evolucao.entries()) {
    const n = a.meses[i];
    if (!n) throw new Error(`anual sem o mês ${i}`);
    expect({ c: m.competencia, aportes: m.aportes, retiradas: m.retiradas, meta: m.meta }).toEqual({
      c: n.competencia,
      aportes: n.aportes,
      retiradas: n.retiradasReserva,
      meta: n.metaReserva,
    });
  }
}

describe('reserva (HU-24, RF-RES-01..03, RN-RES-01/02/05)', () => {
  test('RN-RES-05: saldo = aportes - despesas pagas com reserva até hoje; aporte futuro só entra na evolução', async () => {
    const l = await montar();
    await aporte(l, 50000, '2026-11-05');
    await aporte(l, 30000, '2026-12-10');
    await comReserva(l, 20000, '2026-12-12');
    await aporte(l, 10000, '2026-12-20');

    const r = await reserva(l);
    expect(r.hoje).toBe('2026-12-15');
    // Duas cifras: `saldo` é por data (até hoje); `saldoAcumulado` do mês é por competência (inclui o futuro).
    expect(r.saldo).toBe(60000);
    expect(mes(r, '2026-12')).toMatchObject({
      aportes: 40000,
      retiradas: 20000,
      saldoAcumulado: 70000,
    });
    expect(mes(r, '2026-11')).toMatchObject({ aportes: 50000, retiradas: 0, saldoAcumulado: 50000 });
    expect(r.saldo).not.toBe(mes(r, '2026-12')?.saldoAcumulado as number);
  });

  test('evolução tem 12 meses crescentes, 2026-01 a 2026-12', async () => {
    const l = await montar();
    const r = await reserva(l);
    expect(r.evolucao).toHaveLength(12);
    expect(r.evolucao[0]?.competencia).toBe('2026-01');
    expect(r.evolucao[11]?.competencia).toBe('2026-12');
    expect(r.saldo).toBe(0);
    expect(r.metaVigente).toBeNull();
  });

  test('HU-24 #2: despesa paga com a reserva diminui o saldo e não entra em despesas/saldo do mês', async () => {
    const l = await montar();
    await aporte(l, 30000, '2026-12-03');
    await comReserva(l, 10000, '2026-12-05');
    const antes = await resumo(l, '2026-12');
    expect(antes.despesas).toBe(0);
    expect(antes.aportes).toBe(30000);
    expect(antes.saldo).toBe(-30000); // RN-MES-04: só o aporte sai do saldo do mês
    expect((await reserva(l)).saldo).toBe(20000);
  });

  test('saldo pode ficar negativo (despesa com reserva maior que os aportes)', async () => {
    const l = await montar();
    await comReserva(l, 100000, '2026-12-05');
    const r = await reserva(l);
    expect(r.saldo).toBe(-100000);
    expect(mes(r, '2026-12')?.saldoAcumulado).toBe(-100000);
  });

  test('RF-RES-02 x RF-REL-01: /reserva e /relatorios/anual iguais mês a mês (aportes, retiradas, meta)', async () => {
    const l = await montar();
    const mae = await corpo<{ id: number }>(await l.pedir('POST', '/responsaveis', { nome: 'Mãe' }));
    await consultar(
      l.pool,
      `INSERT INTO meta_mensal (usuario_id, competencia, valor_meta)
       VALUES (:usuario, TO_DATE('2026-02-01', 'YYYY-MM-DD'), 300)`,
      { usuario: l.u.id },
    );
    await consultar(
      l.pool,
      `INSERT INTO meta_mensal (usuario_id, competencia, pct_receita)
       VALUES (:usuario, TO_DATE('2026-06-01', 'YYYY-MM-DD'), 15)`,
      { usuario: l.u.id },
    );
    for (const [i, c] of ['2026-01', '2026-03', '2026-06', '2026-09', '2026-12'].entries()) {
      await lancar(l, { tipo: 'RECEITA', valor: 400000 + i * 1111, data: `${c}-04`, competencia: c });
      await aporte(l, 20000 + i * 333, `${c}-06`);
      await comReserva(l, 4500 + i * 77, `${c}-08`);
      // Despesa de terceiro paga com a reserva também é retirada (RN-RES-02 não depende do responsável).
      await lancar(l, {
        valor: 1234,
        data: `${c}-09`,
        competencia: c,
        pagoComReserva: true,
        responsavelId: mae.id,
        categoriaId: l.mercado,
      });
    }
    await aporte(l, 9900, '2026-12-28'); // data futura: entra pela competência nas duas telas
    await terceiros(l, false);
    await cruzarReservaEAnual(l);
    await terceiros(l, true);
    await cruzarReservaEAnual(l);
    expect(mes(await reserva(l), '2026-12')).toMatchObject({ aportes: 21332 + 9900, retiradas: 4808 + 1234 });
  });

  test('RN-ARE-04: receita de terceiro com incluirTerceiros = 0 entra na meta percentual igual em reserva, resumo e anual', async () => {
    const l = await montar();
    const mae = await corpo<{ id: number }>(await l.pedir('POST', '/responsaveis', { nome: 'Mãe' }));
    await terceiros(l, false);
    await lancar(l, { tipo: 'RECEITA', valor: 300000, data: '2026-12-02', competencia: '2026-12' });
    await lancar(l, {
      tipo: 'RECEITA',
      valor: 100000,
      data: '2026-12-03',
      competencia: '2026-12',
      responsavelId: mae.id,
    });
    expect((await l.pedir('PUT', '/reserva/meta', { tipo: 'PERCENTUAL', percentual: 10 })).status).toBe(200);
    const esperado = 40000; // 10% de (3.000,00 + 1.000,00): a receita não depende de incluir terceiros
    expect(mes(await reserva(l), '2026-12')?.meta).toBe(esperado);
    expect((await resumo(l, '2026-12')).metaReserva).toBe(esperado);
    expect((await anual(l)).meses.find((m) => m.competencia === '2026-12')?.metaReserva).toBe(esperado);
  });

  test('RN-RES-03: despesa paga com a reserva aparece em porCategoria e porResponsavel do resumo', async () => {
    const l = await montar();
    await aporte(l, 30000, '2026-12-03');
    await comReserva(l, 12345, '2026-12-05');
    const s = await resumo(l, '2026-12');
    expect(s.despesas).toBe(0);
    expect(s.porCategoria.find((c) => c.id === l.mercado)?.total).toBe(12345);
    expect(s.porResponsavel.find((r) => r.id === l.titular)?.total).toBe(12345);
  });

  test('PUT /reserva/meta VALOR: vale desde a competência de hoje e aparece no resumo do mês, não no anterior', async () => {
    const l = await montar();
    const res = await l.pedir('PUT', '/reserva/meta', { tipo: 'VALOR', valor: 50000 });
    expect(res.status).toBe(200);
    const r = await corpo<ReservaDto>(res);
    expect(r.metaVigente).toEqual({ tipo: 'VALOR', valor: 50000, desde: '2026-12' });
    expect(mes(r, '2026-12')?.meta).toBe(50000);
    expect(mes(r, '2026-11')?.meta).toBeNull();
    expect((await resumo(l, '2026-12')).metaReserva).toBe(50000);
    expect((await resumo(l, '2026-11')).metaReserva).toBeNull();
  });

  test('PUT PERCENTUAL 10 com receita de 6.802,50 em 12/2026 → metaReserva 68025', async () => {
    const l = await montar();
    await lancar(l, { tipo: 'RECEITA', valor: 680250, data: '2026-12-05', competencia: '2026-12' });
    const res = await l.pedir('PUT', '/reserva/meta', { tipo: 'PERCENTUAL', percentual: 10 });
    expect(res.status).toBe(200);
    expect((await corpo<ReservaDto>(res)).metaVigente).toEqual({
      tipo: 'PERCENTUAL',
      percentual: 10,
      desde: '2026-12',
    });
    expect((await resumo(l, '2026-12')).metaReserva).toBe(68025);
  });

  test('meta trocada antes: meses passados mantêm a meta da época; NENHUMA encerra a meta', async () => {
    const l = await montar();
    await consultar(
      l.pool,
      `INSERT INTO meta_mensal (usuario_id, competencia, valor_meta)
       VALUES (:usuario, TO_DATE('2026-03-01', 'YYYY-MM-DD'), 500)`,
      { usuario: l.u.id },
    );
    const r0 = await reserva(l);
    expect(mes(r0, '2026-05')?.meta).toBe(50000);
    expect(r0.metaVigente).toEqual({ tipo: 'VALOR', valor: 50000, desde: '2026-03' });

    await l.pedir('PUT', '/reserva/meta', { tipo: 'PERCENTUAL', percentual: 20 });
    const r1 = await reserva(l);
    expect(mes(r1, '2026-05')?.meta).toBe(50000);
    expect(r1.metaVigente).toMatchObject({ tipo: 'PERCENTUAL', percentual: 20, desde: '2026-12' });

    const res = await l.pedir('PUT', '/reserva/meta', { tipo: 'NENHUMA' });
    expect((await corpo<ReservaDto>(res)).metaVigente).toBeNull();
    expect(mes(await reserva(l), '2026-05')?.meta).toBe(50000);
  });

  test('PUT repetido na mesma competência substitui a linha (MERGE em uq_meta_competencia)', async () => {
    const l = await montar();
    await l.pedir('PUT', '/reserva/meta', { tipo: 'VALOR', valor: 1000 });
    await l.pedir('PUT', '/reserva/meta', { tipo: 'VALOR', valor: 2000 });
    expect(await l.contar('SELECT COUNT(*) AS n FROM meta_mensal WHERE usuario_id = :u', { u: l.u.id })).toBe(
      1,
    );
    expect((await reserva(l)).metaVigente).toMatchObject({ valor: 2000 });
  });

  test('PUT PERCENTUAL 0 → 400 ENTRADA_INVALIDA', async () => {
    const l = await montar();
    const res = await l.pedir('PUT', '/reserva/meta', { tipo: 'PERCENTUAL', percentual: 0 });
    expect(res.status).toBe(400);
    expect((await corpo<{ code: string }>(res)).code).toBe('ENTRADA_INVALIDA');
  });

  test('UoW: falha depois de gravar a meta desfaz a gravação (rollback)', async () => {
    const l = await montar();
    const caso = new DefinirMetaReserva(new UnitOfWorkPostgres(l.pool), {
      guarda: guardaDeTeste,
      consulta: () => {
        throw new Error('não usado');
      },
      cadastros: () => ({ preferencias: async () => ({ fuso: 'America/Campo_Grande' }) }) as never,
      aReceber: () => {
        throw new Error('não usado');
      },
      reserva: () => {
        throw new Error('falha depois do definir');
      },
      anual: () => {
        throw new Error('não usado');
      },
      metas: (cx, usuarioId) => new RepositorioMetasPostgres(cx, usuarioId),
      tetos: () => {
        throw new Error('não usado');
      },
      relogio: relogioFixo('2026-12-15T15:00:00Z'),
    });
    const ctx = { usuarioId: l.u.id, papel: 'USER', requestId: 't' } as never;
    await expect(caso.rodar({ tipo: 'VALOR', valor: 1000 }, ctx)).rejects.toThrow('falha depois do definir');
    expect(await l.contar('SELECT COUNT(*) AS n FROM meta_mensal WHERE usuario_id = :u', { u: l.u.id })).toBe(
      0,
    );
  });
});
