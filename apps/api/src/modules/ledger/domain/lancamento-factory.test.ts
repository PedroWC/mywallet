import { describe, expect, test } from 'bun:test';
import { type EntradaLancamento, efeito } from './lancamento';
import { LancamentoFactory } from './lancamento-factory';

const hoje = '2026-12-07';
const credito = { tipo: 'CREDITO', diaFechamento: 10, convencao: 'FIM_CICLO' as const };
const base: EntradaLancamento = {
  tipo: 'DESPESA',
  valor: 1000,
  data: '2026-12-12',
  estabelecimento: 'Comper',
  observacao: null,
  meioPagamentoId: 1,
  responsavelId: 1,
  categoriaId: null,
  pagoComReserva: false,
  competencia: null,
};
const criar = (p: Partial<EntradaLancamento> = {}) =>
  LancamentoFactory.criar({ ...base, ...p }, { hoje, meio: credito });

describe('LancamentoFactory (RN-LAN-01/04/10, HU-09)', () => {
  test('competência calculada quando não informada', () => {
    const r = criar();
    expect(r.ok && r.valor.competencia.toString()).toBe('2027-01');
    expect(r.ok && r.valor.competenciaManual).toBe(false);
    expect(r.ok && r.valor.conferido).toBe(false);
    expect(r.ok && r.valor.aConfirmar).toBe(false);
  });
  test('RN-LAN-04: competência informada vira manual', () => {
    const r = criar({ competencia: '2027-02' });
    expect(r.ok && r.valor.competencia.toString()).toBe('2027-02');
    expect(r.ok && r.valor.competenciaManual).toBe(true);
  });
  test('RN-LAN-10: limite de 366 dias', () => {
    expect(criar({ data: '2027-12-08' }).ok).toBe(true);
    const r = criar({ data: '2027-12-09' });
    expect(!r.ok && r.erro.code).toBe('DATA_MUITO_FUTURA');
  });
  test('estabelecimento que normaliza para vazio ("-", "?", "***") → erro no campo estabelecimento', () => {
    for (const estabelecimento of ['-', '?', '***']) {
      const r = criar({ estabelecimento });
      expect(!r.ok && r.erro.code).toBe('ENTRADA_INVALIDA');
      expect(!r.ok && r.erro.detalhes).toEqual({
        erros: [{ campo: 'estabelecimento', mensagem: 'Informe o estabelecimento.' }],
      });
    }
  });
  test('RN-LAN-01: efeito por tipo', () => {
    expect(efeito('RECEITA')).toBe('ENTRADA');
    expect(efeito('ESTORNO')).toBe('ENTRADA');
    expect(efeito('APORTE_RESERVA')).toBe('SAIDA');
    expect(efeito('DESPESA')).toBe('SAIDA');
  });
  test('valor zero ou negativo é inválido', () => {
    for (const valor of [0, -1]) {
      const r = criar({ valor });
      expect(!r.ok && r.erro.code).toBe('VALOR_INVALIDO');
    }
  });
  test('reserva só em despesa', () => {
    const r = criar({ tipo: 'RECEITA', pagoComReserva: true });
    expect(!r.ok && r.erro.code).toBe('RESERVA_SO_DESPESA');
  });
  test('normaliza o estabelecimento', () => {
    const r = criar({ estabelecimento: ' Cömper ' });
    expect(r.ok && r.valor.estabelecimentoNormalizado).toBe('comper');
  });
});

describe('LancamentoFactory zera vínculos', () => {
  test('recorrência, parcela, importação e chave nulos', () => {
    const r = LancamentoFactory.criar(
      {
        tipo: 'DESPESA',
        valor: 100,
        data: '2026-12-01',
        estabelecimento: 'X',
        observacao: null,
        meioPagamentoId: 1,
        responsavelId: 1,
        categoriaId: null,
        pagoComReserva: false,
        competencia: null,
      },
      { hoje: '2026-12-07', meio: { tipo: 'PIX', diaFechamento: null, convencao: 'FIM_CICLO' } },
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect([
        r.valor.recorrenciaId,
        r.valor.parcelaNumero,
        r.valor.importacaoId,
        r.valor.chaveImportacao,
      ]).toEqual([null, null, null, null]);
    }
  });
});
