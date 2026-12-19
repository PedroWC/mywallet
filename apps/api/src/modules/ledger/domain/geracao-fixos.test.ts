import { describe, expect, test } from 'bun:test';
import { Competencia } from '../../../shared-kernel';
import { diaNaCompetencia, planejarGeracao, validarCompetenciaDeGeracao } from './geracao-fixos';
import type { MeioParaCompetencia } from './lancamento';
import type { Recorrencia } from './recorrencia';

const c = (s: string) => {
  const r = Competencia.parse(s);
  if (!r.ok) throw new Error(s);
  return r.valor;
};
const fixa: Recorrencia = {
  id: 1,
  descricao: 'Internet',
  estabelecimento: 'Vivo',
  tipo: 'DESPESA',
  valorPadrao: 9990,
  valorVariavel: false,
  diaMes: 10,
  meioPagamentoId: 1,
  responsavelId: 1,
  categoriaId: null,
  ativa: true,
  inicioCompetencia: c('2026-01'),
  fimCompetencia: null,
};
const variavel: Recorrencia = {
  ...fixa,
  id: 2,
  descricao: 'Luz',
  estabelecimento: 'Energisa',
  valorPadrao: 8000,
  valorVariavel: true,
  diaMes: 31,
};
const pix: MeioParaCompetencia = { tipo: 'PIX', diaFechamento: null, convencao: 'FIM_CICLO' };
const credito: MeioParaCompetencia = { tipo: 'CREDITO', diaFechamento: 10, convencao: 'FIM_CICLO' };

describe('diaNaCompetencia (RN-REC-02, HU-14 #5)', () => {
  test('limita ao último dia', () => {
    expect(diaNaCompetencia(c('2026-04'), 31)).toBe('2026-04-30');
    expect(diaNaCompetencia(c('2027-02'), 31)).toBe('2027-02-28');
    expect(diaNaCompetencia(c('2028-02'), 30)).toBe('2028-02-29');
    expect(diaNaCompetencia(c('2026-04'), 10)).toBe('2026-04-10');
  });
});

describe('planejarGeracao (RN-REC-01/03, HU-14 #3/#4)', () => {
  const meios = new Map([[1, pix]]);
  test('pula as já geradas e usa o valor anterior da variável', () => {
    const r = planejarGeracao([fixa, variavel], {
      competencia: c('2026-11'),
      geradas: new Set([1]),
      valoresAnteriores: new Map([[2, 8530]]),
      meios,
    });
    expect(r.jaExistentes).toBe(1);
    expect(r.planejados).toHaveLength(1);
    const p = r.planejados[0];
    expect(p?.recorrenciaId).toBe(2);
    expect(p?.dados.valor).toBe(8530);
    expect(p?.dados.aConfirmar).toBe(true);
    expect(p?.dados.data).toBe('2026-11-30');
    expect(p?.dados.competencia.toString()).toBe('2026-11');
    expect(p?.dados.recorrenciaId).toBe(2);
    expect(p?.dados.estabelecimentoNormalizado).toBe('energisa');
  });
  test('sem anterior usa o padrão', () => {
    const r = planejarGeracao([variavel], {
      competencia: c('2026-11'),
      geradas: new Set(),
      valoresAnteriores: new Map(),
      meios,
    });
    expect(r.planejados[0]?.dados.valor).toBe(8000);
  });
  test('fixa não fica a confirmar e ignora as que não cobrem', () => {
    const r = planejarGeracao([fixa, { ...variavel, ativa: false }], {
      competencia: c('2026-11'),
      geradas: new Set(),
      valoresAnteriores: new Map([[2, 1]]),
      meios,
    });
    expect(r.planejados).toHaveLength(1);
    expect(r.planejados[0]?.dados.aConfirmar).toBe(false);
    expect(r.planejados[0]?.dados.valor).toBe(9990);
  });
  test('competência forçada: crédito dia 25 em 2026-12 fica manual; Pix não', () => {
    const cred = planejarGeracao([{ ...fixa, diaMes: 25 }], {
      competencia: c('2026-12'),
      geradas: new Set(),
      valoresAnteriores: new Map(),
      meios: new Map([[1, credito]]),
    });
    expect(cred.planejados[0]?.dados.competencia.toString()).toBe('2026-12');
    expect(cred.planejados[0]?.dados.competenciaManual).toBe(true);
    const p = planejarGeracao([{ ...fixa, diaMes: 25 }], {
      competencia: c('2026-12'),
      geradas: new Set(),
      valoresAnteriores: new Map(),
      meios,
    });
    expect(p.planejados[0]?.dados.competenciaManual).toBe(false);
  });
});

describe('validarCompetenciaDeGeracao', () => {
  test('limite de 12 meses', () => {
    expect(validarCompetenciaDeGeracao(c('2027-12'), c('2026-12')).ok).toBe(true);
    const r = validarCompetenciaDeGeracao(c('2028-01'), c('2026-12'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro.code).toBe('COMPETENCIA_MUITO_FUTURA');
  });
});
