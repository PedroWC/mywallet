import { describe, expect, test } from 'bun:test';
import {
  avaliarOrcamento,
  Modo503020,
  politicaPara,
  SemModoOrcamento,
  situacaoDoUso,
} from './politica-orcamento';

const m = new Modo503020({ necessidades: 50, desejos: 30, poupanca: 20 });

describe('PoliticaDeOrcamento (RN-ORC-01..06, HU-17)', () => {
  test('RN-ORC-03: limites = percentual × receitas', () => {
    expect(m.limites(600000)).toEqual([
      { grupo: 'NECESSIDADES', percentual: 50, limite: 300000 },
      { grupo: 'DESEJOS', percentual: 30, limite: 180000 },
      { grupo: 'POUPANCA_DIVIDAS', percentual: 20, limite: 120000 },
    ]);
  });

  test('RN-ORC-03: limite arredondado ao centavo inteiro', () => {
    expect(m.limites(333)?.map((l) => l.limite)).toEqual([167, 100, 67]);
  });

  test('HU-17 #2/#3: uso e situação por grupo', () => {
    const o = avaliarOrcamento(
      m,
      600000,
      { NECESSIDADES: 246000, DESEJOS: 187200, POUPANCA_DIVIDAS: 49200 },
      1500,
    );
    expect(o).toEqual({
      grupos: [
        {
          grupo: 'NECESSIDADES',
          percentual: 50,
          limite: 300000,
          consumo: 246000,
          uso: 82,
          situacao: 'ATENCAO',
        },
        { grupo: 'DESEJOS', percentual: 30, limite: 180000, consumo: 187200, uso: 104, situacao: 'EXCEDIDO' },
        {
          grupo: 'POUPANCA_DIVIDAS',
          percentual: 20,
          limite: 120000,
          consumo: 49200,
          uso: 41,
          situacao: 'NEUTRO',
        },
      ],
      naoClassificado: 1500,
    });
  });

  test('RN-ORC-06: bordas de 80% e 100% são atenção', () => {
    expect(situacaoDoUso(240000, 300000)).toEqual({ uso: 80, situacao: 'ATENCAO' });
    expect(situacaoDoUso(300000, 300000)).toEqual({ uso: 100, situacao: 'ATENCAO' });
    expect(situacaoDoUso(300001, 300000).situacao).toBe('EXCEDIDO');
    expect(situacaoDoUso(239999, 300000).situacao).toBe('NEUTRO');
  });

  test('RN-ORC-06: receita zero → uso nulo; consumo > 0 excede, 0 é neutro', () => {
    expect(situacaoDoUso(100, 0)).toEqual({ uso: null, situacao: 'EXCEDIDO' });
    expect(situacaoDoUso(0, 0)).toEqual({ uso: null, situacao: 'NEUTRO' });
  });

  test('HU-17 #1 / RN-ORC-01: SemModoOrcamento → sem limites e sem orçamento', () => {
    const s = new SemModoOrcamento();
    expect(s.limites(600000)).toBeNull();
    expect(avaliarOrcamento(s, 600000, { NECESSIDADES: 1, DESEJOS: 1, POUPANCA_DIVIDAS: 1 }, 1)).toBeNull();
  });

  test('politicaPara escolhe a estratégia pelas preferências', () => {
    const base = { modoOrcamento: false, pctNecessidades: 60, pctDesejos: 20, pctPoupanca: 20 };
    expect(politicaPara(base)).toBeInstanceOf(SemModoOrcamento);
    const ligada = politicaPara({ ...base, modoOrcamento: true });
    expect(ligada).toBeInstanceOf(Modo503020);
    expect(ligada.limites(1000)?.map((l) => l.limite)).toEqual([600, 200, 200]);
  });
});
