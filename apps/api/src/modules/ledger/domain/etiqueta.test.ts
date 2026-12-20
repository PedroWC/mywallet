import { describe, expect, test } from 'bun:test';
import {
  nomeValido,
  normalizarNomeEtiqueta,
  podeCriarMais,
  todasExistem,
  validarQuantidadePorLancamento,
} from './etiqueta';

describe('etiqueta (T2-O3 #8)', () => {
  test('T2-O3 #8 CA-E02: nomes iguais depois de normalizar', () => {
    expect(normalizarNomeEtiqueta('Viagem  Bônito')).toBe(normalizarNomeEtiqueta('viagem bonito'));
  });
  test('nome só com símbolos é inválido; espaços repetidos viram um', () => {
    expect(nomeValido('?').ok).toBe(false);
    const r = nomeValido('  Viagem   Bonito ');
    expect(r.ok && r.valor).toBe('Viagem Bonito');
  });
  test('T2-O3 #8 CA-E03: limite de 200 por usuário', () => {
    expect(podeCriarMais(199).ok).toBe(true);
    const r = podeCriarMais(200);
    expect(!r.ok && r.erro.code).toBe('ETIQUETA_LIMITE');
  });
  test('T2-O3 #8 CA-E05: limite de 10 por lançamento', () => {
    expect(validarQuantidadePorLancamento(Array.from({ length: 10 }, (_, i) => i + 1)).ok).toBe(true);
    expect(validarQuantidadePorLancamento(Array.from({ length: 11 }, (_, i) => i + 1)).ok).toBe(false);
  });
  test('T2-O3 #8 CA-E06: etiqueta que não existe para o usuário é 404', () => {
    expect(todasExistem([1, 2], [1, 2]).ok).toBe(true);
    const r = todasExistem([1, 3], [1]);
    expect(!r.ok && r.erro.tipo).toBe('NAO_ENCONTRADO');
  });
});
