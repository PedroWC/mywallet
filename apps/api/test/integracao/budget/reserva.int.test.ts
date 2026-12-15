import { describe, expect, test } from 'bun:test';
import type { ReservaDto, ResumoMesDto } from '@extrato/shared';
import { UnitOfWorkOracle } from '../../../src/infra/oracle/unit-of-work';
import { DefinirMetaReserva } from '../../../src/modules/budget/application/definir-meta-reserva';
import { RepositorioMetasOracle } from '../../../src/modules/budget/infra/meta-repositorio-oracle';
import { relogioFixo } from '../../../src/shared-kernel';
import { montarLedger } from '../../support/ledger-http';
import { consultar } from '../../support/oracle';
import { emitirAccessToken, errosDoApp } from '../../support/usuarios';

type Ledger = Awaited<ReturnType<typeof montarLedger>>;

const corpo = async <T>(res: Response) => (await res.json()) as T;

/** Relógio em 2026-12-15; o token é reemitido nesse instante (o do `montarLedger` expira antes). */
async function montar(): Promise<Ledger> {
  const l = await montarLedger();
  l.relogio.definir('2026-12-15T15:00:00Z');
  const token = await emitirAccessToken(l.u, l.relogio);
  // Um 500 falha mostrando o erro registrado pelo app (causa, não só o status).
  const pedir: Ledger['pedir'] = async (metodo, caminho, corpo) => {
    const res = await l.app.request(`/api/v1${caminho}`, {
      method: metodo,
      headers: {
        'X-Real-IP': '198.51.100.88',
        Authorization: `Bearer ${token}`,
        ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    });
    if (res.status === 500) throw new Error(`500 em ${metodo} ${caminho}: ${errosDoApp()}`);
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
  lancar(l, { tipo: 'APORTE_RESERVA', valor, data, competencia: data.slice(0, 7) });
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
    const caso = new DefinirMetaReserva(new UnitOfWorkOracle(l.pool), {
      consulta: () => {
        throw new Error('não usado');
      },
      cadastros: () => ({ preferencias: async () => ({ fuso: 'America/Campo_Grande' }) as never }),
      aReceber: () => {
        throw new Error('não usado');
      },
      reserva: () => {
        throw new Error('falha depois do definir');
      },
      anual: () => {
        throw new Error('não usado');
      },
      metas: (cx, usuarioId) => new RepositorioMetasOracle(cx, usuarioId),
      relogio: relogioFixo('2026-12-15T15:00:00Z'),
    });
    const ctx = { usuarioId: l.u.id, papel: 'USER', requestId: 't' } as never;
    await expect(caso.rodar({ tipo: 'VALOR', valor: 1000 }, ctx)).rejects.toThrow('falha depois do definir');
    expect(await l.contar('SELECT COUNT(*) AS n FROM meta_mensal WHERE usuario_id = :u', { u: l.u.id })).toBe(
      0,
    );
  });
});
