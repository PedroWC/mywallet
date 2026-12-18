import { describe, expect, test } from 'bun:test';
import {
  DESCRICAO_NORMALIZADA_PADRAO,
  extrairParcela,
  normalizarDescricaoItem,
  normalizarDescricaoParaGravar,
  similaridade,
} from './descricao';

describe('extrairParcela (RN-FAT-06)', () => {
  test('sufixo n/N', () => expect(extrairParcela('GTA6 03/04')).toEqual({ numero: 3, total: 4 }));
  test('com PARC e "de"', () => {
    expect(extrairParcela('CAPACETE PARC 02/04')).toEqual({ numero: 2, total: 4 });
    expect(extrairParcela('CAPACETE 02 DE 04')).toEqual({ numero: 2, total: 4 });
    expect(extrairParcela('CAPACETE PARCELA 02/04')).toEqual({ numero: 2, total: 4 });
  });
  test('n > N não é parcela', () => {
    expect(extrairParcela('UBER 13/12')).toBeNull();
    expect(extrairParcela('LOJA 05/04')).toBeNull();
  });
  test('UBER 10/12 é lido como parcela', () =>
    expect(extrairParcela('UBER 10/12')).toEqual({ numero: 10, total: 12 }));
  test('sem sufixo', () => expect(extrairParcela('COMPER')).toBeNull());
});

describe('normalizarDescricaoItem', () => {
  test('remove sufixo de parcela e PARC', () => {
    expect(normalizarDescricaoItem('Capacete PARC 02/04')).toBe('capacete');
    expect(normalizarDescricaoItem('GTA6 03/04')).toBe('gta6');
  });
});

describe('normalizarDescricaoParaGravar (M-02)', () => {
  test('CA-04: descrição só de símbolos recebe o rótulo padrão (a coluna normalizada não aceita vazio)', () => {
    for (const d of ['***', '- 1/3', '?', '   ']) {
      expect(normalizarDescricaoItem(d)).toBe('');
      expect(normalizarDescricaoParaGravar(d)).toBe(DESCRICAO_NORMALIZADA_PADRAO);
    }
    expect(DESCRICAO_NORMALIZADA_PADRAO).toBe('sem descricao');
  });
  test('CA-04: descrição normal não muda', () => {
    expect(normalizarDescricaoParaGravar('Capacete PARC 02/04')).toBe('capacete');
  });
});

describe('similaridade (RN-FAT-07)', () => {
  test('CA-30: texto só de símbolos nunca casa por similaridade, nem com outro só de símbolos', () => {
    expect(similaridade('***', '###')).toBe(0);
    expect(similaridade('***', 'COMPER')).toBe(0);
  });
  test('ignora caixa e acentos', () =>
    expect(similaridade('DROGARIA SAO PAULO', 'Drogaria São Paulo')).toBe(1));
  test('ignora parcela', () => expect(similaridade('GTA6 03/04', 'gta6')).toBe(1));
  test('diferentes', () => expect(similaridade('Comper', 'Drogaria')).toBeLessThan(0.7));
  test('curtas', () => {
    expect(similaridade('a', 'b')).toBe(0);
    expect(similaridade('a', 'a')).toBe(1);
  });
});
