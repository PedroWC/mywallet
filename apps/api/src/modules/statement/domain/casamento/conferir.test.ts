import { describe, expect, test } from 'bun:test';
import { CTX, cand, item } from './apoio.test-util';
import { conferir } from './conferir';
import type { ItemFatura, LancamentoCandidato, RegraDeCasamento } from './regras';

const status = (r: ReturnType<typeof conferir>, id: number) => r.get(id)?.status;
const lid = (r: ReturnType<typeof conferir>, id: number) => r.get(id)?.lancamentoId;

function embaralhar<T>(xs: T[]): T[] {
  return [...xs].reverse();
}

describe('conferir (docs/06 §7)', () => {
  test('HU-19 #1: valor igual a 2 dias → CONFERIDO; a 3 dias → PROVAVEL (não exata)', () => {
    const i = [item(1, '2026-12-09', 'DROGARIA', 1250)];
    expect(conferir(i, [cand(10, '2026-12-07', 'Drogaria', 1250)], CTX).get(1)).toEqual({
      status: 'CONFERIDO',
      lancamentoId: 10,
      pontuacao: 95,
    });
    expect(status(conferir(i, [cand(10, '2026-12-06', 'Drogaria', 1250)], CTX), 1)).toBe('PROVAVEL');
  });

  test('HU-19 #2 / RN-FAT-11: a 6 dias → PROVAVEL com o candidato; a 11 dias → SO_NA_FATURA', () => {
    const i = [item(1, '2026-12-09', 'DROGARIA', 1250)];
    const r = conferir(i, [cand(10, '2026-12-03', 'Drogaria', 1250)], CTX);
    expect(status(r, 1)).toBe('PROVAVEL');
    expect(lid(r, 1)).toBe(10);
    expect(conferir(i, [cand(10, '2026-11-28', 'Drogaria', 1250)], CTX).get(1)).toEqual({
      status: 'SO_NA_FATURA',
      lancamentoId: null,
      pontuacao: null,
    });
  });

  test('HU-19 #3: Drogaria São Paulo 750 → DIVERGENTE; Comper 750 → SO_NA_FATURA', () => {
    const i = [item(1, '2026-12-09', 'DROGARIA SAO PAULO', 1250)];
    const r = conferir(i, [cand(10, '2026-12-09', 'Drogaria São Paulo', 750)], CTX);
    expect(status(r, 1)).toBe('DIVERGENTE');
    expect(lid(r, 1)).toBe(10);
    expect(status(conferir(i, [cand(10, '2026-12-09', 'Comper', 750)], CTX), 1)).toBe('SO_NA_FATURA');
  });

  test('HU-19 #5 / RN-FAT-08: GTA6 03/04 × parcela 3/4 distante → CONFERIDO; 2/4 não; 11000 → DIVERGENTE', () => {
    const i = [item(1, '2026-12-20', 'GTA6 03/04', 11247, { parcelaNumero: 3, parcelaTotal: 4 })];
    const p = (n: number, valor = 11247) =>
      cand(30, '2026-06-25', 'gta6', valor, { parcelamentoId: 7, parcelaNumero: n, parcelaTotal: 4 });
    expect(status(conferir(i, [p(3)], CTX), 1)).toBe('CONFERIDO');
    expect(status(conferir(i, [p(2)], CTX), 1)).toBe('SO_NA_FATURA');
    expect(status(conferir(i, [p(3, 11000)], CTX), 1)).toBe('DIVERGENTE');
  });

  test('HU-19 #6 / RN-FAT-13: PAGAMENTO → IGNORADO sem lançamento', () => {
    const i = [item(1, '2026-12-09', 'PAGAMENTO RECEBIDO', -5000, { categoriaItem: 'PAGAMENTO' })];
    const c = [cand(10, '2026-12-09', 'Pagamento recebido', 5000, { tipo: 'ESTORNO' })];
    expect(conferir(i, c, CTX).get(1)).toEqual({ status: 'IGNORADO', lancamentoId: null, pontuacao: null });
  });

  test('HU-19 #8 / RN-FAT-10: dois itens iguais e dois lançamentos iguais → CONFERIDO e DUPLICADO', () => {
    const i = [item(1, '2026-12-09', 'IFOOD', 4590), item(2, '2026-12-09', 'IFOOD', 4590)];
    const c = [cand(10, '2026-12-09', 'iFood', 4590), cand(11, '2026-12-09', 'iFood', 4590)];
    const r = conferir(i, c, CTX);
    expect(r.get(1)).toEqual({ status: 'CONFERIDO', lancamentoId: 10, pontuacao: 100 });
    expect(r.get(2)).toEqual({ status: 'DUPLICADO', lancamentoId: null, pontuacao: null });
  });

  test('RN-FAT-10: duplicado depende de data, descrição normalizada e valor', () => {
    const i = [
      item(1, '2026-12-09', 'IFOOD', 4590),
      item(2, '2026-12-10', 'IFOOD', 4590),
      item(3, '2026-12-09', 'IFOOD', 4591),
      item(4, '2026-12-09', 'UBER', 4590),
    ];
    const r = conferir(i, [], CTX);
    expect([1, 2, 3, 4].map((id) => status(r, id))).toEqual([
      'SO_NA_FATURA',
      'SO_NA_FATURA',
      'SO_NA_FATURA',
      'SO_NA_FATURA',
    ]);
  });

  test('CA-31 / RN-FAT-10: itens distintos só de símbolos (mesmo rótulo gravado) não são duplicados', () => {
    const sem = { descricaoNormalizada: 'sem descricao' };
    const i = [item(1, '2026-12-05', '***', 1000, sem), item(2, '2026-12-05', '###', 1000, sem)];
    const r = conferir(i, [], CTX);
    expect([1, 2].map((id) => status(r, id))).toEqual(['SO_NA_FATURA', 'SO_NA_FATURA']);
    // A mesma descrição original, mesma data e valor continua sendo duplicado.
    const iguais = [item(3, '2026-12-05', '***', 1000, sem), item(4, '2026-12-05', '***', 1000, sem)];
    expect(status(conferir(iguais, [], CTX), 4)).toBe('DUPLICADO');
  });

  test('RN-FAT-10: PAGAMENTO repetido não vira DUPLICADO; o primeiro duplicado é o de menor id', () => {
    const pg = { categoriaItem: 'PAGAMENTO' as const };
    const i = [
      item(5, '2026-12-09', 'IFOOD', 4590),
      item(3, '2026-12-09', 'IFOOD', 4590),
      item(1, '2026-12-01', 'PAGAMENTO', -100, pg),
      item(2, '2026-12-01', 'PAGAMENTO', -100, pg),
    ];
    const r = conferir(i, [], CTX);
    expect(status(r, 1)).toBe('IGNORADO');
    expect(status(r, 2)).toBe('IGNORADO');
    expect(status(r, 3)).toBe('SO_NA_FATURA');
    expect(status(r, 5)).toBe('DUPLICADO');
  });

  test('RN-FAT-10: parcelas diferentes (LOJA 1/3 e LOJA 2/3) no mesmo dia e valor não são duplicados', () => {
    const i = [
      item(1, '2026-12-09', 'LOJA', 3000, { parcelaNumero: 1, parcelaTotal: 3 }),
      item(2, '2026-12-09', 'LOJA', 3000, { parcelaNumero: 2, parcelaTotal: 3 }),
    ];
    const r = conferir(i, [], CTX);
    expect([status(r, 1), status(r, 2)]).toEqual(['SO_NA_FATURA', 'SO_NA_FATURA']);
    const iguais = [...i, item(3, '2026-12-09', 'LOJA', 3000, { parcelaNumero: 2, parcelaTotal: 3 })];
    expect(status(conferir(iguais, [], CTX), 3)).toBe('DUPLICADO');
  });

  test('RN-FAT-10: item já decidido de menor id ocupa a chave; o de maior id não', () => {
    const a = item(1, '2026-12-09', 'IFOOD', 4590);
    const b = item(2, '2026-12-09', 'IFOOD', 4590);
    // A decidido (fora do casamento) → B continua DUPLICADO.
    expect(status(conferir([b], [], CTX, undefined, [a]), 2)).toBe('DUPLICADO');
    // B decidido → A, o primeiro, não vira duplicado.
    expect(status(conferir([a], [], CTX, undefined, [b]), 1)).toBe('SO_NA_FATURA');
    // PAGAMENTO decidido não ocupa chave.
    const pg = item(1, '2026-12-09', 'IFOOD', 4590, { categoriaItem: 'PAGAMENTO' });
    expect(status(conferir([b], [], CTX, undefined, [pg]), 2)).toBe('SO_NA_FATURA');
  });

  test('RN-FAT-09: dois itens de mesmo valor e um lançamento → o mais próximo vence', () => {
    // o item 1 está a 2 dias e vem antes; o item 2 está a 1 dia
    const i = [item(1, '2026-12-07', 'MERCADO', 3000), item(2, '2026-12-10', 'MERCADO', 3000)];
    const c = [cand(10, '2026-12-09', 'Mercado', 3000)];
    for (const ordem of [i, embaralhar(i)]) {
      const r = conferir(ordem, c, CTX);
      expect(r.get(2)).toMatchObject({ status: 'CONFERIDO', lancamentoId: 10 });
      expect(r.get(1)).toEqual({ status: 'SO_NA_FATURA', lancamentoId: null, pontuacao: null });
    }
  });

  test('RN-FAT-09: o item exato vence o provável mesmo vindo depois na ordem', () => {
    const i = [item(1, '2026-12-01', 'MERCADO', 3000), item(2, '2026-12-08', 'MERCADO', 3000)];
    const c = [cand(10, '2026-12-08', 'Mercado', 3000)];
    const r = conferir(i, c, CTX);
    expect(r.get(2)).toMatchObject({ status: 'CONFERIDO', lancamentoId: 10 });
    expect(status(r, 1)).toBe('SO_NA_FATURA');
  });

  test('RN-FAT-09: um lançamento casa com no máximo um item (sem reuso entre regras)', () => {
    // item 1 reserva como PROVAVEL; o item 2 (divergente possível) não pode reusar
    const i = [item(1, '2026-12-01', 'MERCADO', 3000), item(2, '2026-12-08', 'MERCADO', 2000)];
    const c = [cand(10, '2026-12-08', 'Mercado', 3000)];
    const r = conferir(i, c, CTX);
    expect(r.get(1)).toMatchObject({ status: 'PROVAVEL', lancamentoId: 10 });
    expect(status(r, 2)).toBe('SO_NA_FATURA');
  });

  test('empate total entre itens: vence o menor id do item, com o menor id de candidato', () => {
    const i = [item(2, '2026-12-09', 'MERCADO', 3000), item(1, '2026-12-09', 'MERCADO ', 3000)];
    const c = [cand(11, '2026-12-09', 'Mercado', 3000)];
    for (const ordem of [i, embaralhar(i)]) {
      for (const cs of [c, embaralhar(c)]) {
        const r = conferir(ordem, cs, CTX);
        // a descrição normalizada difere ("mercado " × "mercado"), então não são duplicados
        expect(lid(r, 1)).toBe(11);
        expect(status(r, 2)).toBe('SO_NA_FATURA');
      }
    }
  });

  test('determinismo: mesma entrada em qualquer ordem → mesmo resultado', () => {
    const i: ItemFatura[] = [
      item(1, '2026-12-09', 'DROGARIA', 1250),
      item(2, '2026-12-09', 'DROGARIA', 1250),
      item(3, '2026-12-05', 'POSTO SHELL', 20000),
      item(4, '2026-12-11', 'POSTO SHELL', 19000),
      item(5, '2026-12-20', 'GTA6 03/04', 11247, { parcelaNumero: 3, parcelaTotal: 4 }),
      item(6, '2026-12-12', 'LOJA X', -2000),
    ];
    const c: LancamentoCandidato[] = [
      cand(10, '2026-12-08', 'Drogaria', 1250),
      cand(11, '2026-12-10', 'Drogaria', 1250),
      cand(12, '2026-12-11', 'Posto Shell', 20000),
      cand(13, '2026-06-25', 'gta6', 11247, { parcelamentoId: 1, parcelaNumero: 3, parcelaTotal: 4 }),
      cand(14, '2026-12-12', 'Loja X', 2000, { tipo: 'ESTORNO' }),
    ];
    const base = [...conferir(i, c, CTX).entries()];
    expect([...conferir(embaralhar(i), embaralhar(c), CTX).entries()]).toEqual(base);
    expect(base.map(([id, r]) => [id, r.status, r.lancamentoId])).toEqual([
      [1, 'CONFERIDO', 10],
      [2, 'DUPLICADO', null],
      [3, 'PROVAVEL', 12],
      [4, 'SO_NA_FATURA', null],
      [5, 'CONFERIDO', 13],
      [6, 'CONFERIDO', 14],
    ]);
  });

  test('virada de ano: 2026-12-31 × 2027-01-01 → CONFERIDO', () => {
    const r = conferir(
      [item(1, '2026-12-31', 'PADARIA', 900)],
      [cand(10, '2027-01-01', 'Padaria', 900)],
      CTX,
    );
    expect(status(r, 1)).toBe('CONFERIDO');
  });

  test('UBER 10/12 sem parcelamento × lançamento comum Uber 2350 → CONFERIDO pela regra A', () => {
    const i = [item(1, '2026-12-09', 'UBER 10/12', 2350, { parcelaNumero: 10, parcelaTotal: 12 })];
    const r = conferir(i, [cand(10, '2026-12-09', 'Uber', 2350)], CTX);
    expect(r.get(1)).toMatchObject({ status: 'CONFERIDO', lancamentoId: 10 });
  });

  test('RN-FAT-13: ESTORNO -2000 × DESPESA 2000 → SO_NA_FATURA; × ESTORNO 2000 → CONFERIDO', () => {
    const i = [item(1, '2026-12-09', 'LOJA X', -2000)];
    expect(status(conferir(i, [cand(10, '2026-12-09', 'Loja X', 2000)], CTX), 1)).toBe('SO_NA_FATURA');
    const r = conferir(i, [cand(10, '2026-12-09', 'Loja X', 2000, { tipo: 'ESTORNO' })], CTX);
    expect(r.get(1)).toMatchObject({ status: 'CONFERIDO', lancamentoId: 10 });
  });

  test('aceita lista de regras injetada (Strategy)', () => {
    const r = conferir(
      [item(1, '2026-12-09', 'DROGARIA', 1250)],
      [cand(10, '2026-12-09', 'Drogaria', 1250)],
      CTX,
      [],
    );
    expect(status(r, 1)).toBe('SO_NA_FATURA');
  });

  test('o mapa sai em ordem de id do item', () => {
    const r = conferir([item(3, '2026-12-09', 'A', 1), item(1, '2026-12-09', 'B', 2)], [], CTX);
    expect([...r.keys()]).toEqual([1, 3]);
  });

  test('regra só com o contrato `tentar` (sem `classificar`) também funciona', () => {
    const soMesmoDia: RegraDeCasamento = {
      nome: 'mesmo-dia',
      prioridade: 1,
      tentar: (i, cs) => {
        const c = cs.find((x) => x.data === i.data);
        return c ? { lancamentoId: c.id, status: 'PROVAVEL', pontuacao: 1 } : null;
      },
    };
    const i = [item(1, '2026-12-09', 'A', 100), item(2, '2026-12-10', 'B', 200)];
    const c = [cand(10, '2026-12-09', 'x', 999), cand(11, '2026-12-01', 'y', 200)];
    const r = conferir(i, c, CTX, [soMesmoDia]);
    expect(r.get(1)).toEqual({ status: 'PROVAVEL', lancamentoId: 10, pontuacao: 1 });
    expect(status(r, 2)).toBe('SO_NA_FATURA');
  });

  test('desempenho: 300 itens × 300 candidatos em menos de 3 s', () => {
    const its: ItemFatura[] = [];
    const cs: LancamentoCandidato[] = [];
    for (let k = 0; k < 300; k++) {
      const d = `2026-12-${String(1 + (k % 28)).padStart(2, '0')}`;
      its.push(item(k + 1, d, `ESTABELECIMENTO NUMERO ${k}`, 1000 + k));
      cs.push(cand(10000 + k, d, `Estabelecimento numero ${k}`, 1000 + k));
    }
    const t = performance.now();
    const r = conferir(its, cs, CTX);
    expect(performance.now() - t).toBeLessThan(3000);
    expect([...r.values()].every((x) => x.status === 'CONFERIDO')).toBe(true);
  });
});
