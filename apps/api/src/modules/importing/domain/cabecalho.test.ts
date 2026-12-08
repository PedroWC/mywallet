import { describe, expect, test } from 'bun:test';
import { localizarCabecalho } from './cabecalho';
import type { LinhaBruta } from './planilha';

const l = (numero: number, valores: LinhaBruta['valores']): LinhaBruta => ({ numero, valores });

describe('localizarCabecalho (RF-IMP)', () => {
  test('acha o cabeçalho na linha 2 com sinônimos e acentos', () => {
    const r = localizarCabecalho([
      l(1, ['Extrato de novembro']),
      l(2, ['Data', 'Descrição', 'Valor', 'Proprietário', 'Categoria', 'isPg', 'Obs.']),
      l(3, ['01/11/2026', 'Mercado', 10, 'Nubank', null, null, null]),
    ]);
    expect(r).toEqual({
      numero: 2,
      indices: { data: 0, estabelecimento: 1, valor: 2, proprietario: 3, categoria: 4, pg: 5, obs: 6 },
    });
  });

  test('colunas opcionais ausentes e sinônimos local/dono/pago/observação', () => {
    const r = localizarCabecalho([l(1, [null, 'DONO', 'local', 'data', 'VALOR', 'pago', 'Observação'])]);
    expect(r).toEqual({
      numero: 1,
      indices: { proprietario: 1, estabelecimento: 2, data: 3, valor: 4, pg: 5, obs: 6 },
    });
  });

  test('sem coluna obrigatória → null', () => {
    expect(localizarCabecalho([l(1, ['Data', 'Estabelecimento', 'Valor'])])).toBeNull();
  });

  test('procura só nas 10 primeiras linhas', () => {
    const linhas = Array.from({ length: 10 }, (_, i) => l(i + 1, ['x']));
    linhas.push(l(11, ['Data', 'Estabelecimento', 'Valor', 'Proprietario']));
    expect(localizarCabecalho(linhas)).toBeNull();
  });
});
