import { describe, expect, test } from 'bun:test';
import { lancamentoEntradaSchema, recorrenciaEntradaSchema } from '../packages/shared/src';
import { corpoDaRecorrencia, corpoDoLancamento } from './telas-povoamento';

const IDS = { meio: 7, categoria: 3, responsavel: 1 };

describe('T2-O5 CA-Z01: povoamento das capturas respeita lançamento por tipo', () => {
  test('receita sai sem categoria e o corpo passa no schema', () => {
    const corpo = corpoDoLancamento({
      tipo: 'RECEITA',
      valor: 120_000,
      data: '2026-11-16',
      estabelecimento: 'Freela de design',
      meio: IDS.meio,
      categoria: IDS.categoria,
      responsavel: IDS.responsavel,
    });
    expect(corpo.categoriaId).toBeNull();
    expect(lancamentoEntradaSchema.safeParse(corpo).success).toBe(true);
  });

  test('aporte à reserva sai sem meio de pagamento e sem categoria', () => {
    const corpo = corpoDoLancamento({
      tipo: 'APORTE_RESERVA',
      valor: 80_000,
      data: '2026-12-02',
      estabelecimento: 'Aporte extra (13º)',
      meio: IDS.meio,
      categoria: IDS.categoria,
      responsavel: IDS.responsavel,
    });
    expect(corpo.meioPagamentoId).toBeNull();
    expect(corpo.categoriaId).toBeNull();
    expect(lancamentoEntradaSchema.safeParse(corpo).success).toBe(true);
  });

  test('despesa mantém meio e categoria', () => {
    const corpo = corpoDoLancamento({
      valor: 5_590,
      data: '2026-12-03',
      estabelecimento: 'Mercado',
      meio: IDS.meio,
      categoria: IDS.categoria,
      responsavel: IDS.responsavel,
    });
    expect(corpo.meioPagamentoId).toBe(IDS.meio);
    expect(corpo.categoriaId).toBe(IDS.categoria);
  });

  test('recorrência de aporte sai sem meio e sem categoria; a de receita sem categoria', () => {
    const base = {
      descricao: 'Fixo',
      valorPadrao: 50_000,
      diaMes: 6,
      meio: IDS.meio,
      categoria: IDS.categoria,
      responsavel: IDS.responsavel,
      inicioCompetencia: '2026-01',
    };
    const aporte = corpoDaRecorrencia({ ...base, descricao: 'Aporte na reserva', tipo: 'APORTE_RESERVA' });
    expect(aporte.meioPagamentoId).toBeNull();
    expect(aporte.categoriaId).toBeNull();
    expect(recorrenciaEntradaSchema.safeParse(aporte).success).toBe(true);
    const receita = corpoDaRecorrencia({ ...base, descricao: 'Salário', tipo: 'RECEITA' });
    expect(receita.categoriaId).toBeNull();
    expect(receita.meioPagamentoId).toBe(IDS.meio);
    expect(recorrenciaEntradaSchema.safeParse(receita).success).toBe(true);
  });
});
