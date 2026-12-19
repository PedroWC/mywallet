import { describe, expect, test } from 'bun:test';
import { adicionarDias, Competencia } from '../../../shared-kernel';
import type { MeioParaCompetencia } from './lancamento';
import type { EntradaParcelamento } from './parcelamento';
import { adicionarMesesData, ParcelamentoFactory, parcelasAfetadas } from './parcelamento';

const c = (s: string) => {
  const r = Competencia.parse(s);
  if (!r.ok) throw new Error(s);
  return r.valor;
};
const hoje = '2026-12-07';
const credito: MeioParaCompetencia = { tipo: 'CREDITO', diaFechamento: 10, convencao: 'FIM_CICLO' };
const pix: MeioParaCompetencia = { tipo: 'PIX', diaFechamento: null, convencao: 'FIM_CICLO' };
const entrada: EntradaParcelamento = {
  estabelecimento: 'Magazine',
  valorParcela: 11247,
  totalParcelas: 4,
  dataCompra: '2026-06-25',
  meioPagamentoId: 1,
  responsavelId: 1,
  categoriaId: null,
  primeiraCompetencia: null,
};
const criar = (e: Partial<EntradaParcelamento>, meio = credito) => {
  const r = ParcelamentoFactory.criar({ ...entrada, ...e }, { hoje, meio });
  if (!r.ok) throw new Error(r.erro.code);
  return r.valor;
};

describe('ParcelamentoFactory (RN-PAR-01/02, HU-15 #1)', () => {
  test('crédito fechamento 10 compra dia 25', () => {
    const { parcelas, parcelamento } = criar({});
    expect(parcelas.map((p) => p.competencia.toString())).toEqual([
      '2026-07',
      '2026-08',
      '2026-09',
      '2026-10',
    ]);
    expect(parcelas.map((p) => p.parcelaNumero)).toEqual([1, 2, 3, 4]);
    expect(parcelas.map((p) => p.data)).toEqual(['2026-06-25', '2026-07-25', '2026-08-25', '2026-09-25']);
    expect(parcelas.every((p) => p.valor === 11247 && p.tipo === 'DESPESA')).toBe(true);
    expect(parcelamento.primeiraCompetencia.toString()).toBe('2026-07');
  });
  test('Pix', () => {
    const { parcelas } = criar({}, pix);
    expect(parcelas.map((p) => p.competencia.toString())).toEqual([
      '2026-06',
      '2026-07',
      '2026-08',
      '2026-09',
    ]);
  });
  test('primeira competência informada, virada de ano', () => {
    const { parcelas } = criar({ primeiraCompetencia: '2026-11' });
    expect(parcelas.map((p) => p.competencia.toString())).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
  });
  test('compra no dia 31', () => {
    const { parcelas } = criar({ dataCompra: '2026-01-31', totalParcelas: 3 });
    expect(parcelas.map((p) => p.data)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31']);
  });
  test('RN-LAN-10 só na compra', () => {
    const r = ParcelamentoFactory.criar(
      { ...entrada, dataCompra: adicionarDias(hoje, 367) },
      { hoje, meio: pix },
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro.code).toBe('DATA_MUITO_FUTURA');
    const longo = criar({ dataCompra: hoje, totalParcelas: 120 }, pix);
    expect(longo.parcelas).toHaveLength(120);
  });
  test('N fora de 2..120 e valor inválido', () => {
    for (const totalParcelas of [1, 121]) {
      const r = ParcelamentoFactory.criar({ ...entrada, totalParcelas }, { hoje, meio: pix });
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.erro.code).toBe('ENTRADA_INVALIDA');
        expect(JSON.stringify(r.erro.detalhes)).toContain('totalParcelas');
      }
    }
    expect(ParcelamentoFactory.criar({ ...entrada, valorParcela: 0 }, { hoje, meio: pix }).ok).toBe(false);
  });
  test('descrição cortada em 120', () => {
    const { parcelamento } = criar({ estabelecimento: 'x'.repeat(150) });
    expect(parcelamento.descricao).toHaveLength(120);
  });
  test('revisão final #10: descrição cortada por ponto de código (sem partir emoji)', () => {
    const { parcelamento } = criar({ estabelecimento: `${'x'.repeat(119)}🛒🛒` });
    expect(Array.from(parcelamento.descricao)).toHaveLength(120);
    expect(parcelamento.descricao.endsWith('🛒')).toBe(true);
  });
  test('revisão final #10: estabelecimento que normaliza para vazio é recusado', () => {
    for (const estabelecimento of ['-', ' ? ']) {
      const r = ParcelamentoFactory.criar({ ...entrada, estabelecimento }, { hoje, meio: pix });
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.erro.code).toBe('ENTRADA_INVALIDA');
        expect(JSON.stringify(r.erro.detalhes)).toContain('estabelecimento');
      }
    }
  });
  test('revisão final #10: primeira competência até 12 meses à frente; 13 é COMPETENCIA_MUITO_FUTURA', () => {
    expect(criar({ primeiraCompetencia: '2027-12' }).parcelamento.primeiraCompetencia.toString()).toBe(
      '2027-12',
    );
    const r = ParcelamentoFactory.criar({ ...entrada, primeiraCompetencia: '2028-01' }, { hoje, meio: pix });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erro.code).toBe('COMPETENCIA_MUITO_FUTURA');
      expect(r.erro.tipo).toBe('REGRA');
    }
  });
});

describe('adicionarMesesData', () => {
  test('limita ao último dia', () => {
    expect(adicionarMesesData('2026-01-31', 1)).toBe('2026-02-28');
    expect(adicionarMesesData('2027-12-15', 1)).toBe('2028-01-15');
    expect(adicionarMesesData('2028-01-31', 1)).toBe('2028-02-29');
  });
});

describe('parcelasAfetadas (RN-PAR-03/04)', () => {
  test('só futuras e não conferidas', () => {
    const ps = [
      { competencia: c('2026-07'), conferido: true },
      { competencia: c('2026-08'), conferido: false },
      { competencia: c('2026-09'), conferido: true },
      { competencia: c('2026-10'), conferido: false },
    ];
    expect(parcelasAfetadas(ps, c('2026-08'))).toEqual(ps.slice(3));
  });
});
