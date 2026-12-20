import { describe, expect, test } from 'bun:test';
import type { RelatorioAnualDto, ResumoMesDto } from '@extrato/shared';
import { montarLedger } from '../../support/ledger-http';
import { consultar } from '../../support/postgres';
import { emitirAccessToken, errosDoApp, marcaDeErros } from '../../support/usuarios';

type Ledger = Awaited<ReturnType<typeof montarLedger>>;

const corpo = async <T>(res: Response) => (await res.json()) as T;

/** Relógio em 2026-12-15; um 500 falha mostrando só os erros registrados desde a requisição. */
async function montar(): Promise<Ledger> {
  const l = await montarLedger();
  l.relogio.definir('2026-12-15T15:00:00Z');
  const token = await emitirAccessToken(l.u, l.relogio);
  const pedir: Ledger['pedir'] = async (metodo, caminho, corpo) => {
    const antes = marcaDeErros();
    const res = await l.app.request(`/api/v1${caminho}`, {
      method: metodo,
      headers: {
        'X-Real-IP': '198.51.100.89',
        Authorization: `Bearer ${token}`,
        ...(corpo === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    });
    if (res.status === 500) {
      throw new Error(`500 em ${metodo} ${caminho}: ${errosDoApp(antes)}`);
    }
    return res;
  };
  return { ...l, pedir };
}

let seq = 0;
async function lancar(l: Ledger, comp: string, dados: Record<string, unknown>): Promise<void> {
  seq += 1;
  const res = await l.pedir('POST', '/lancamentos', {
    estabelecimento: `Anual ${seq}`,
    data: `${comp}-05`,
    competencia: comp,
    meioPagamentoId: l.contaPropria,
    responsavelId: l.titular,
    ...dados,
  });
  expect(res.status).toBe(201);
}

async function anual(l: Ledger, ano = 2026): Promise<RelatorioAnualDto> {
  const res = await l.pedir('GET', `/relatorios/anual?ano=${ano}`);
  expect(res.status).toBe(200);
  return corpo<RelatorioAnualDto>(res);
}

async function resumo(l: Ledger, comp: string): Promise<ResumoMesDto> {
  const res = await l.pedir('GET', `/mes/resumo?competencia=${comp}`);
  expect(res.status).toBe(200);
  return corpo<ResumoMesDto>(res);
}

async function terceiros(l: Ledger, incluir: boolean): Promise<void> {
  const atual = await corpo<Record<string, unknown>>(await l.pedir('GET', '/preferencias'));
  const res = await l.pedir('PUT', '/preferencias', { ...atual, incluirTerceirosNoSaldo: incluir });
  expect(res.status).toBe(200);
}

async function conferir(l: Ledger): Promise<void> {
  const r = await anual(l);
  expect(r.meses).toHaveLength(12);
  for (const m of r.meses) {
    const s = await resumo(l, m.competencia);
    expect({ c: m.competencia, receitas: m.receitas, despesas: m.despesas, aportes: m.aportes }).toEqual({
      c: m.competencia,
      receitas: s.receitas,
      despesas: s.despesas,
      aportes: s.aportes,
    });
    expect(m.saldo, m.competencia).toBe(s.saldo);
    expect(m.metaReserva, m.competencia).toBe(s.metaReserva);
  }
}

describe('GET /relatorios/anual (HU-26, RF-REL-01, S-18 x S-04)', () => {
  test('mês a mês igual a /mes/resumo, com terceiros desligado e ligado (RN-ARE-04, RN-MES-04)', async () => {
    const l = await montar();
    const mae = await corpo<{ id: number }>(await l.pedir('POST', '/responsaveis', { nome: 'Mãe' }));
    for (const comp of ['2026-02', '2026-07', '2026-12']) {
      await lancar(l, comp, { tipo: 'RECEITA', valor: 500000 });
      await lancar(l, comp, { valor: 12345, categoriaId: l.mercado });
      await lancar(l, comp, { tipo: 'ESTORNO', valor: 2000, categoriaId: l.mercado });
      await lancar(l, comp, { tipo: 'APORTE_RESERVA', valor: 30000, meioPagamentoId: null });
      await lancar(l, comp, { valor: 7000, pagoComReserva: true, categoriaId: l.mercado });
      await lancar(l, comp, {
        valor: 9999,
        responsavelId: mae.id,
        meioPagamentoId: l.credito,
        categoriaId: l.mercado,
      });
    }
    // Fixos: parcelamento (2 parcelas desde dez) e recorrência gerada em dezembro (RN-MES-02).
    const parc = await l.pedir('POST', '/parcelamentos', {
      estabelecimento: 'Geladeira',
      valorParcela: 10000,
      totalParcelas: 2,
      dataCompra: '2026-12-01',
      meioPagamentoId: l.contaPropria,
      responsavelId: l.titular,
    });
    expect(parc.status).toBe(201);
    const fixo = await l.pedir('POST', '/recorrencias', {
      descricao: 'Internet',
      valorPadrao: 9990,
      diaMes: 10,
      meioPagamentoId: l.contaPropria,
      responsavelId: l.titular,
      inicioCompetencia: '2026-12',
    });
    expect(fixo.status).toBe(201);
    expect((await l.pedir('POST', '/recorrencias/geracao', { competencia: '2026-12' })).status).toBe(200);
    expect((await resumo(l, '2026-12')).fixos).toBeGreaterThan(0);
    await terceiros(l, false);
    await conferir(l);
    const fora = (await anual(l)).meses.find((m) => m.competencia === '2026-07');
    expect(fora).toMatchObject({ receitas: 500000, despesas: 10345, aportes: 30000, retiradasReserva: 7000 });

    await terceiros(l, true);
    await conferir(l);
    const dentro = (await anual(l)).meses.find((m) => m.competencia === '2026-07');
    expect(dentro?.despesas).toBe(20344);
    expect((await anual(l)).totais).toMatchObject({
      receitas: 1500000,
      aportes: 90000,
      retiradasReserva: 21000,
    });
  });

  test('meta trocada em julho (VALOR → PERCENTUAL 10) mantém VALOR de jan a jun', async () => {
    const l = await montar();
    await consultar(
      l.pool,
      `INSERT INTO meta_mensal (usuario_id, competencia, valor_meta)
       VALUES (:usuario, TO_DATE('2026-03-01', 'YYYY-MM-DD'), 500)`,
      { usuario: l.u.id },
    );
    await consultar(
      l.pool,
      `INSERT INTO meta_mensal (usuario_id, competencia, pct_receita)
       VALUES (:usuario, TO_DATE('2026-07-01', 'YYYY-MM-DD'), 10)`,
      { usuario: l.u.id },
    );
    await lancar(l, '2026-08', { tipo: 'RECEITA', valor: 400000 });
    const r = await anual(l);
    const meta = (c: string) => r.meses.find((m) => m.competencia === c)?.metaReserva;
    expect(meta('2026-02')).toBeNull();
    for (const c of ['2026-03', '2026-04', '2026-05', '2026-06']) expect(meta(c)).toBe(50000);
    expect(meta('2026-07')).toBe(0);
    expect(meta('2026-08')).toBe(40000);
    await conferir(l);
  });

  test('ano fora do intervalo ou não numérico → 400 ENTRADA_INVALIDA', async () => {
    const l = await montar();
    for (const ano of ['1999', '2101', 'abc', '']) {
      const res = await l.pedir('GET', `/relatorios/anual?ano=${ano}`);
      expect(res.status, ano).toBe(400);
      expect((await corpo<{ code: string }>(res)).code).toBe('ENTRADA_INVALIDA');
    }
    expect((await l.pedir('GET', '/relatorios/anual')).status).toBe(400);
  });
});
