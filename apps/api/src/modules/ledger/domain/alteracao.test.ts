import { describe, expect, test } from 'bun:test';
import { Competencia } from '../../../shared-kernel';
import { aplicarAlteracao, mudaCampoVinculado } from './alteracao';
import type {
  DadosLancamento,
  EntradaAlteracao,
  EntradaLancamento,
  Lancamento,
  MeioParaCompetencia,
} from './lancamento';

const hoje = '2026-12-07';
const credito: MeioParaCompetencia = { tipo: 'CREDITO', diaFechamento: 10, convencao: 'FIM_CICLO' };
const pix: MeioParaCompetencia = { tipo: 'PIX', diaFechamento: null, convencao: 'FIM_CICLO' };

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
  recorrenciaId: 7,
  parcelaNumero: null,
  importacaoId: 3,
  chaveImportacao: 'abc',
  origem: 'APP',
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
const alterar = (a: Lancamento, e: Partial<EntradaAlteracao>, meio = credito, confirmarConferido = false) =>
  aplicarAlteracao(a, { ...entrada, ...e }, { hoje, meio, confirmarConferido });

describe('aplicarAlteracao (RN-LAN-05/08/10)', () => {
  test('RN-LAN-05: automática recalcula ao trocar o meio', () => {
    const r = alterar(atual, { meioPagamentoId: 2 }, pix);
    expect(r.ok && r.valor.dados.competencia.toString()).toBe('2026-12');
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
  test('RN-LAN-08: mudar o tipo exige confirmação e desfaz a conferência', () => {
    const sem = alterar(conferido, { tipo: 'ESTORNO' });
    expect(!sem.ok && sem.erro.code).toBe('CONFIRMACAO_CONFERIDO_NECESSARIA');
    const com = alterar(conferido, { tipo: 'ESTORNO' }, credito, true);
    expect(com.ok && com.valor.dados.conferido).toBe(false);
    expect(com.ok && com.valor.mudouCampoVinculado).toBe(true);
  });
  test('RN-LAN-08: só categoria mantém conferido', () => {
    const r = alterar(conferido, { categoriaId: 3 });
    expect(r.ok && r.valor.dados.conferido).toBe(true);
  });
  test('RN-LAN-08: confirmado desfaz conferência', () => {
    const r = alterar(conferido, { valor: 2000 }, credito, true);
    expect(r.ok && r.valor.dados.conferido).toBe(false);
    expect(r.ok && r.valor.dados.conferidoEm).toBeNull();
  });
  test('valor alterado limpa aConfirmar', () => {
    const r = alterar({ ...atual, aConfirmar: true }, { valor: 2000 });
    expect(r.ok && r.valor.dados.aConfirmar).toBe(false);
  });
  test('RN-REC-03/HU-13 #4: salvar com o mesmo valor confirma (limpa aConfirmar)', () => {
    const r = alterar({ ...atual, aConfirmar: true }, {});
    expect(r.ok && r.valor.dados.aConfirmar).toBe(false);
  });
  test('mudouChaveDuplicidade', () => {
    const r = alterar(atual, { estabelecimento: 'Outro' });
    expect(r.ok && r.valor.mudouChaveDuplicidade).toBe(true);
  });
});

describe('competência omitida, nula ou informada no PUT (RN-LAN-04/05)', () => {
  const manual: Lancamento = { ...atual, competencia: Competencia.de(2027, 3), competenciaManual: true };
  // Competência gravada diferente da que o cálculo daria hoje (ex.: o fechamento do meio mudou depois).
  const automaticoDesatualizado: Lancamento = { ...atual, competencia: Competencia.de(2026, 12) };
  const comp = (r: ReturnType<typeof alterar>) =>
    r.ok ? [r.valor.dados.competencia.toString(), r.valor.dados.competenciaManual] : r.erro.code;

  test('RN-LAN-04: omitida em lançamento manual mantém a competência e a flag', () => {
    expect(comp(alterar(manual, { competencia: undefined, categoriaId: 3, data: '2026-12-20' }))).toEqual([
      '2027-03',
      true,
    ]);
  });
  test('RN-LAN-05: omitida em automático sem mudar data nem meio mantém a gravada', () => {
    expect(comp(alterar(automaticoDesatualizado, { competencia: undefined, observacao: 'x' }))).toEqual([
      '2026-12',
      false,
    ]);
  });
  test('RN-LAN-05: omitida em automático com data ou meio alterado recalcula', () => {
    expect(comp(alterar(automaticoDesatualizado, { competencia: undefined, data: '2026-12-13' }))).toEqual([
      '2027-01',
      false,
    ]);
    expect(comp(alterar(atual, { competencia: undefined, meioPagamentoId: 2 }, pix))).toEqual([
      '2026-12',
      false,
    ]);
  });
  test('RN-LAN-05: null volta à automática explicitamente', () => {
    expect(comp(alterar(manual, { competencia: null }))).toEqual(['2027-01', false]);
  });
  test('RN-LAN-04: string informada vira manual', () => {
    expect(comp(alterar(atual, { competencia: '2027-05' }))).toEqual(['2027-05', true]);
  });
});

describe('mudaCampoVinculado (RN-LAN-08/09)', () => {
  test('RN-LAN-08/09: tipo, valor, data, meio e competência contam; estabelecimento e categoria não', () => {
    const { id: _id, criadoEm: _c, ...dados } = atual;
    const muda = (extra: Partial<DadosLancamento>) => mudaCampoVinculado(atual, { ...dados, ...extra });
    expect(muda({ categoriaId: 9, estabelecimento: 'X', estabelecimentoNormalizado: 'x' })).toBe(false);
    expect(muda({ valor: 1 })).toBe(true);
    expect(muda({ tipo: 'ESTORNO' })).toBe(true);
    expect(muda({ data: '2026-12-13' })).toBe(true);
    expect(muda({ meioPagamentoId: 2 })).toBe(true);
    expect(muda({ competencia: Competencia.de(2027, 2) })).toBe(true);
    expect(muda({ competencia: Competencia.de(2027, 1) })).toBe(false);
  });
  test('aplicarAlteracao informa a mudança e exige confirmação de conferido também para a competência', () => {
    expect(alterar(atual, { categoriaId: 3 }).ok && alterar(atual, { categoriaId: 3 })).toMatchObject({
      valor: { mudouCampoVinculado: false },
    });
    const r = alterar(atual, { competencia: '2027-04' });
    expect(r.ok && r.valor.mudouCampoVinculado).toBe(true);
    const conferido: Lancamento = { ...atual, conferido: true, conferidoEm: new Date() };
    const sem = alterar(conferido, { competencia: '2027-04' });
    expect(!sem.ok && sem.erro.code).toBe('CONFIRMACAO_CONFERIDO_NECESSARIA');
    const com = alterar(conferido, { competencia: '2027-04' }, credito, true);
    expect(com.ok && com.valor.dados.conferido).toBe(false);
  });
});

describe('aplicarAlteracao preserva vínculos', () => {
  test('recorrência, parcela, importação e chave', () => {
    const r = aplicarAlteracao(
      { ...atual, parcelamentoId: 5, parcelaNumero: 2 },
      { ...entrada, valor: 2000 },
      {
        hoje,
        meio: credito,
        confirmarConferido: false,
      },
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.valor.dados.recorrenciaId).toBe(7);
      expect(r.valor.dados.parcelaNumero).toBe(2);
      expect(r.valor.dados.importacaoId).toBe(3);
      expect(r.valor.dados.chaveImportacao).toBe('abc');
    }
  });
});
