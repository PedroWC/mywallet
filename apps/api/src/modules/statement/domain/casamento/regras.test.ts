import { describe, expect, test } from 'bun:test';
import { CTX, cand, item } from './apoio.test-util';
import { pontuacao, REGRAS_PADRAO, RegraDivergente, RegraExata, RegraParcela, RegraProvavel } from './regras';

const exata = new RegraExata();
const parcela = new RegraParcela();
const provavel = new RegraProvavel();
const divergente = new RegraDivergente();

describe('REGRAS_PADRAO (RN-FAT-09)', () => {
  test('ordem A, parcelas, B, C com prioridade 1..4', () => {
    expect(REGRAS_PADRAO.map((r) => [r.nome, r.prioridade])).toEqual([
      ['exata', 1],
      ['parcela', 2],
      ['provavel', 3],
      ['divergente', 4],
    ]);
  });
});

describe('RegraExata (RN-FAT-05)', () => {
  const i = item(1, '2026-12-09', 'DROGARIA', 1250);
  test('HU-19 #1: valor igual a 2 dias → CONFERIDO', () => {
    expect(exata.tentar(i, [cand(10, '2026-12-07', 'Drogaria', 1250)], CTX)).toEqual({
      lancamentoId: 10,
      status: 'CONFERIDO',
      pontuacao: 95,
    });
  });
  test('HU-19 #1: a 3 dias não é exata', () => {
    expect(exata.tentar(i, [cand(10, '2026-12-06', 'Drogaria', 1250)], CTX)).toBeNull();
  });
  test('data posterior também conta pela diferença absoluta', () => {
    expect(exata.tentar(i, [cand(10, '2026-12-11', 'Drogaria', 1250)], CTX)?.status).toBe('CONFERIDO');
  });
  test('valor diferente não é exata', () => {
    expect(exata.tentar(i, [cand(10, '2026-12-09', 'Drogaria', 1251)], CTX)).toBeNull();
  });
  test('a tolerância vem do contexto', () => {
    const c = [cand(10, '2026-12-04', 'Drogaria', 1250)];
    expect(exata.tentar(i, c, CTX)).toBeNull();
    expect(exata.tentar(i, c, { ...CTX, toleranciaDias: 5 })?.status).toBe('CONFERIDO');
  });
  test('virada de ano: 2026-12-31 × 2027-01-01 → CONFERIDO', () => {
    const r = exata.tentar(
      item(1, '2026-12-31', 'PADARIA', 900),
      [cand(3, '2027-01-01', 'Padaria', 900)],
      CTX,
    );
    expect(r?.status).toBe('CONFERIDO');
  });
  test('RN-FAT-13: ESTORNO -2000 × DESPESA 2000 não casa; × ESTORNO 2000 casa', () => {
    const e = item(1, '2026-12-09', 'LOJA X', -2000);
    expect(exata.tentar(e, [cand(10, '2026-12-09', 'Loja X', 2000)], CTX)).toBeNull();
    expect(
      exata.tentar(e, [cand(11, '2026-12-09', 'Loja X', 2000, { tipo: 'ESTORNO' })], CTX)?.lancamentoId,
    ).toBe(11);
  });
  test('item de compra não casa com lançamento ESTORNO', () => {
    expect(exata.tentar(i, [cand(10, '2026-12-09', 'Drogaria', 1250, { tipo: 'ESTORNO' })], CTX)).toBeNull();
  });
  test('RN-FAT-13: crédito decide pelo sinal, não pela categoria (ESTORNO ANUIDADE, CRED IOF, ESTORNO DE JUROS)', () => {
    for (const [desc, valor] of [
      ['ESTORNO ANUIDADE', -3990],
      ['CRED IOF', -123],
      ['ESTORNO DE JUROS', -1200],
    ] as const) {
      // Itens gravados antes da correção podiam vir como ANUIDADE/ENCARGO com valor negativo.
      for (const categoriaItem of ['ESTORNO', 'ANUIDADE', 'ENCARGO'] as const) {
        const e = item(1, '2026-12-09', desc, valor, { categoriaItem });
        const abs = Math.abs(valor);
        expect(exata.tentar(e, [cand(10, '2026-12-09', desc, abs)], CTX)).toBeNull();
        expect(
          exata.tentar(e, [cand(11, '2026-12-09', desc, abs, { tipo: 'ESTORNO' })], CTX)?.lancamentoId,
        ).toBe(11);
      }
    }
  });
  test('ENCARGO casa com DESPESA', () => {
    const enc = item(1, '2026-12-09', 'IOF', 120, { categoriaItem: 'ENCARGO' });
    expect(exata.tentar(enc, [cand(10, '2026-12-09', 'IOF', 120)], CTX)?.status).toBe('CONFERIDO');
  });
  test('RN-FAT-09: desempate por menor diferença de dias', () => {
    const c = [cand(10, '2026-12-07', 'Drogaria', 1250), cand(11, '2026-12-08', 'Drogaria', 1250)];
    expect(exata.tentar(i, c, CTX)?.lancamentoId).toBe(11);
    expect(exata.tentar(i, [...c].reverse(), CTX)?.lancamentoId).toBe(11);
  });
  test('RN-FAT-09: mesmo dia, vence a maior similaridade', () => {
    const c = [cand(10, '2026-12-09', 'Posto', 1250), cand(11, '2026-12-09', 'Drogaria', 1250)];
    expect(exata.tentar(i, c, CTX)?.lancamentoId).toBe(11);
    expect(exata.tentar(i, [...c].reverse(), CTX)?.lancamentoId).toBe(11);
  });
  test('empate total: vence o menor id, independente da ordem', () => {
    const c = [cand(12, '2026-12-09', 'Drogaria', 1250), cand(11, '2026-12-09', 'Drogaria', 1250)];
    expect(exata.tentar(i, c, CTX)?.lancamentoId).toBe(11);
    expect(exata.tentar(i, [...c].reverse(), CTX)?.lancamentoId).toBe(11);
  });
  test('sem candidatos → null', () => expect(exata.tentar(i, [], CTX)).toBeNull());
});

describe('RegraParcela (RN-FAT-08)', () => {
  const gta = item(1, '2026-12-20', 'GTA6 03/04', 11247, { parcelaNumero: 3, parcelaTotal: 4 });
  const p = (id: number, n: number, valor = 11247, data = '2026-06-25') =>
    cand(id, data, 'gta6', valor, { parcelamentoId: 7, parcelaNumero: n, parcelaTotal: 4 });
  test('HU-19 #5: parcela 3/4 com data distante → CONFERIDO', () => {
    expect(parcela.tentar(gta, [p(30, 3)], CTX)?.status).toBe('CONFERIDO');
    expect(parcela.tentar(gta, [p(30, 3)], CTX)?.lancamentoId).toBe(30);
  });
  test('HU-19 #5: parcela 2/4 não casa', () => expect(parcela.tentar(gta, [p(20, 2)], CTX)).toBeNull());
  test('HU-19 #5: parcela 3/4 com valor 11000 → DIVERGENTE', () => {
    expect(parcela.tentar(gta, [p(30, 3, 11000)], CTX)?.status).toBe('DIVERGENTE');
  });
  test('total de parcelas diferente não casa', () => {
    const c = cand(30, '2026-06-25', 'gta6', 11247, { parcelamentoId: 7, parcelaNumero: 3, parcelaTotal: 5 });
    expect(parcela.tentar(gta, [c], CTX)).toBeNull();
  });
  test('descrição diferente não casa', () => {
    const c = cand(30, '2026-06-25', 'Mercado', 11247, {
      parcelamentoId: 7,
      parcelaNumero: 3,
      parcelaTotal: 4,
    });
    expect(parcela.tentar(gta, [c], CTX)).toBeNull();
  });
  test('item sem parcela → null', () => {
    expect(parcela.tentar(item(1, '2026-12-20', 'GTA6', 11247), [p(30, 3)], CTX)).toBeNull();
  });
  test('o limiar vem do contexto', () => {
    const c = cand(30, '2026-06-25', 'gta6 ed', 11247, {
      parcelamentoId: 7,
      parcelaNumero: 3,
      parcelaTotal: 4,
    });
    expect(parcela.tentar(gta, [c], CTX)).not.toBeNull();
    expect(parcela.tentar(gta, [c], { ...CTX, similaridadeMinima: 0.99 })).toBeNull();
  });
  test('desempate: valor igual antes do divergente (maior pontuação) e menor id', () => {
    expect(parcela.tentar(gta, [p(31, 3, 11000), p(32, 3)], CTX)?.lancamentoId).toBe(32);
    expect(parcela.tentar(gta, [p(32, 3), p(31, 3)], CTX)?.lancamentoId).toBe(31);
  });
});

describe('RegraProvavel (RN-FAT-06)', () => {
  const i = item(1, '2026-12-09', 'DROGARIA', 1250);
  test('HU-19 #2: valor igual a 6 dias → PROVAVEL', () => {
    expect(provavel.tentar(i, [cand(10, '2026-12-03', 'Farmácia', 1250)], CTX)).toMatchObject({
      lancamentoId: 10,
      status: 'PROVAVEL',
    });
  });
  test('limites: 2 dias não (é exata), 3 e 10 sim, 11 não', () => {
    expect(provavel.tentar(i, [cand(10, '2026-12-07', 'x', 1250)], CTX)).toBeNull();
    expect(provavel.tentar(i, [cand(10, '2026-12-06', 'x', 1250)], CTX)).not.toBeNull();
    expect(provavel.tentar(i, [cand(10, '2026-11-29', 'x', 1250)], CTX)).not.toBeNull();
    expect(provavel.tentar(i, [cand(10, '2026-11-28', 'x', 1250)], CTX)).toBeNull();
  });
  test('valor diferente não é provável', () => {
    expect(provavel.tentar(i, [cand(10, '2026-12-03', 'Drogaria', 1200)], CTX)).toBeNull();
  });
});

describe('RegraDivergente (RN-FAT-07)', () => {
  const i = item(1, '2026-12-09', 'DROGARIA SAO PAULO', 1250);
  test('HU-19 #3: Drogaria São Paulo 750 no mesmo dia → DIVERGENTE', () => {
    expect(divergente.tentar(i, [cand(10, '2026-12-09', 'Drogaria São Paulo', 750)], CTX)?.status).toBe(
      'DIVERGENTE',
    );
  });
  test('HU-19 #3: Comper 750 não casa', () => {
    expect(divergente.tentar(i, [cand(10, '2026-12-09', 'Comper', 750)], CTX)).toBeNull();
  });
  test('fora da tolerância de data não casa', () => {
    expect(divergente.tentar(i, [cand(10, '2026-12-06', 'Drogaria São Paulo', 750)], CTX)).toBeNull();
  });
  test('valor igual não é divergente', () => {
    expect(divergente.tentar(i, [cand(10, '2026-12-09', 'Drogaria São Paulo', 1250)], CTX)).toBeNull();
  });
  test('o limiar vem do contexto', () => {
    const c = [cand(10, '2026-12-09', 'Comper', 750)];
    expect(divergente.tentar(i, c, { ...CTX, similaridadeMinima: 0 })?.status).toBe('DIVERGENTE');
  });
  test('ESTORNO só diverge de ESTORNO', () => {
    const e = item(1, '2026-12-09', 'LOJA X', -2000);
    expect(divergente.tentar(e, [cand(10, '2026-12-09', 'Loja X', 1500)], CTX)).toBeNull();
    expect(
      divergente.tentar(e, [cand(10, '2026-12-09', 'Loja X', 1500, { tipo: 'ESTORNO' })], CTX)?.status,
    ).toBe('DIVERGENTE');
  });
});

describe('pontuacao (docs/06 §7)', () => {
  test('valor igual, mesmo dia, descrição igual → 100', () => {
    expect(pontuacao(item(1, '2026-12-09', 'DROGARIA', 1250), cand(1, '2026-12-09', 'Drogaria', 1250))).toBe(
      100,
    );
  });
  test('valor 750 de 1250, mesmo dia, descrição igual → 76', () => {
    // sv = 1 − 500/1250 = 0,6 → 100·(0,36 + 0,25 + 0,15) = 76
    expect(pontuacao(item(1, '2026-12-09', 'DROGARIA', 1250), cand(1, '2026-12-09', 'Drogaria', 750))).toBe(
      76,
    );
  });
  test('estorno usa o valor absoluto do item; 10+ dias zera a parcela de data', () => {
    expect(
      pontuacao(
        item(1, '2026-12-09', 'LOJA', -2000),
        cand(1, '2026-11-20', 'Loja', 2000, { tipo: 'ESTORNO' }),
      ),
    ).toBe(75);
  });
  test('item de valor zero não divide por zero', () => {
    expect(pontuacao(item(1, '2026-12-09', 'LOJA', 0), cand(1, '2026-12-09', 'Loja', 10))).toBe(40);
  });
});
