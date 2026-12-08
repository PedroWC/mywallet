import { describe, expect, test } from 'bun:test';
import { Competencia } from '../../../shared-kernel';
import { aplicarAlteracao, mudaValorDataOuMeio } from './alteracao';
import type { EntradaLancamento, Lancamento, MeioParaCompetencia } from './lancamento';

const hoje = '2026-12-07';
const credito: MeioParaCompetencia = { tipo: 'CREDITO', diaFechamento: 10 };
const pix: MeioParaCompetencia = { tipo: 'PIX', diaFechamento: null };

const atual: Lancamento = {
  id: 1,
  tipo: 'DESPESA',
  data: '2026-12-12',
  competencia: Competencia.de(2027, 1),
  competenciaManual: false,
  estabelecimento: 'Comper',
  estabelecimentoNormalizado: 'comper',
  observacao: null,
  valor: 1000,
  meioPagamentoId: 1,
  responsavelId: 1,
  categoriaId: null,
  pagoComReserva: false,
  aConfirmar: false,
  conferido: false,
  conferidoEm: null,
  parcelamentoId: null,
  criadoEm: new Date('2026-12-01T00:00:00Z'),
};
const entrada: EntradaLancamento = {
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
const alterar = (a: Lancamento, e: Partial<EntradaLancamento>, meio = credito, confirmarConferido = false) =>
  aplicarAlteracao(a, { ...entrada, ...e }, { hoje, meio, confirmarConferido });

describe('aplicarAlteracao (RN-LAN-05/08/10)', () => {
  test('RN-LAN-05: automática recalcula ao trocar o meio', () => {
    const r = alterar(atual, { meioPagamentoId: 2 }, pix);
    expect(r.ok && r.valor.dados.competencia.toString()).toBe('2026-12');
    expect(r.ok && r.valor.mudouValorDataOuMeio).toBe(true);
  });
  const manual: Lancamento = { ...atual, competencia: Competencia.de(2027, 3), competenciaManual: true };
  test('RN-LAN-05: manual informada continua manual', () => {
    const r = alterar(manual, { data: '2026-12-20', competencia: '2027-03' });
    expect(r.ok && r.valor.dados.competencia.toString()).toBe('2027-03');
    expect(r.ok && r.valor.dados.competenciaManual).toBe(true);
  });
  test('RN-LAN-05: competencia null volta à automática', () => {
    const r = alterar(manual, { data: '2026-12-20', competencia: null }, pix);
    expect(r.ok && r.valor.dados.competencia.toString()).toBe('2026-12');
    expect(r.ok && r.valor.dados.competenciaManual).toBe(false);
  });
  test('RN-LAN-10 só vale se a data mudou', () => {
    const velho: Lancamento = { ...atual, data: '2029-01-01' };
    expect(alterar(velho, { data: '2029-01-01', valor: 5 }).ok).toBe(true);
    const r = alterar(atual, { data: '2027-12-09' });
    expect(!r.ok && r.erro.code).toBe('DATA_MUITO_FUTURA');
  });
  const conferido: Lancamento = { ...atual, conferido: true, conferidoEm: new Date() };
  test('RN-LAN-08: exige confirmação ao mudar valor', () => {
    const r = alterar(conferido, { valor: 2000 });
    expect(!r.ok && r.erro.code).toBe('CONFIRMACAO_CONFERIDO_NECESSARIA');
  });
  test('RN-LAN-08: só categoria mantém conferido', () => {
    const r = alterar(conferido, { categoriaId: 3 });
    expect(r.ok && r.valor.dados.conferido).toBe(true);
    expect(r.ok && r.valor.mudouValorDataOuMeio).toBe(false);
  });
  test('RN-LAN-08: confirmado desfaz conferência', () => {
    const r = alterar(conferido, { valor: 2000 }, credito, true);
    expect(r.ok && r.valor.dados.conferido).toBe(false);
    expect(r.ok && r.valor.dados.conferidoEm).toBeNull();
    expect(r.ok && r.valor.mudouValorDataOuMeio).toBe(true);
  });
  test('valor alterado limpa aConfirmar', () => {
    const r = alterar({ ...atual, aConfirmar: true }, { valor: 2000 });
    expect(r.ok && r.valor.dados.aConfirmar).toBe(false);
  });
  test('mudouChaveDuplicidade', () => {
    const r = alterar(atual, { estabelecimento: 'Outro' });
    expect(r.ok && r.valor.mudouChaveDuplicidade).toBe(true);
  });
});

describe('mudaValorDataOuMeio (RN-LAN-08/09)', () => {
  test('categoria ou estabelecimento não contam; valor, data e meio sim', () => {
    const soCategoria: EntradaLancamento = { ...entrada, categoriaId: 9, estabelecimento: 'X' };
    expect(mudaValorDataOuMeio(atual, soCategoria)).toBe(false);
    expect(mudaValorDataOuMeio(atual, { ...entrada, valor: 1 })).toBe(true);
    expect(mudaValorDataOuMeio(atual, { ...entrada, data: '2026-12-13' })).toBe(true);
    expect(mudaValorDataOuMeio(atual, { ...entrada, meioPagamentoId: 2 })).toBe(true);
  });
});
