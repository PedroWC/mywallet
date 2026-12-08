import { describe, expect, test } from 'bun:test';
import { Competencia } from '../../../shared-kernel';
import { cobre, type Recorrencia, situacao, validarEncerramento } from './recorrencia';

const c = (s: string) => {
  const r = Competencia.parse(s);
  if (!r.ok) throw new Error(s);
  return r.valor;
};
const base: Recorrencia = {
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

describe('cobre (RN-REC-01, HU-13 #2/#3)', () => {
  test('pausada não cobre', () => expect(cobre({ ...base, ativa: false }, c('2026-12'))).toBe(false));
  test('início futuro não cobre', () =>
    expect(cobre({ ...base, inicioCompetencia: c('2027-01') }, c('2026-12'))).toBe(false));
  test('fim anterior não cobre', () =>
    expect(cobre({ ...base, fimCompetencia: c('2026-11') }, c('2026-12'))).toBe(false));
  test('fim igual cobre', () =>
    expect(cobre({ ...base, fimCompetencia: c('2026-12') }, c('2026-12'))).toBe(true));
  test('ativa sem fim cobre', () => expect(cobre(base, c('2026-12'))).toBe(true));
});

describe('situacao', () => {
  test('três valores', () => {
    expect(situacao(base)).toBe('ATIVA');
    expect(situacao({ ...base, ativa: false })).toBe('PAUSADA');
    expect(situacao({ ...base, fimCompetencia: c('2026-12') })).toBe('ENCERRADA');
    expect(situacao({ ...base, ativa: false, fimCompetencia: c('2026-12') })).toBe('ENCERRADA');
  });
});

describe('validarEncerramento', () => {
  test('fim antes do início falha', () => {
    const r = validarEncerramento(base, c('2025-12'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro.code).toBe('ENCERRAMENTO_INVALIDO');
  });
  test('fim igual ao início passa', () => expect(validarEncerramento(base, c('2026-01')).ok).toBe(true));
});
