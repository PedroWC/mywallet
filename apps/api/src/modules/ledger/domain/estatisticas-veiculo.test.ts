import { describe, expect, test } from 'bun:test';
import { calcularEstatisticas, type PontoDeAbastecimento } from './estatisticas-veiculo';

// Funcionalidade 8, F3 (RN-VEI-05..07; CA-12..CA-18). Tudo em inteiros: km, mililitros, centavos.
let seq = 0;
const ab = (
  data: string,
  odometroKm: number,
  litros: number,
  extra: Partial<PontoDeAbastecimento> = {},
): PontoDeAbastecimento => ({
  lancamentoId: ++seq,
  data,
  odometroKm,
  litrosMl: litros * 1000,
  valor: Math.round(litros * 600), // R$ 6,00/L
  combustivel: 'GASOLINA',
  tanqueCheio: true,
  ...extra,
});

const periodo = { de: '2026-01-01', ate: '2026-12-31', agrupar: 'mes' as const };

describe('segmentos de consumo', () => {
  test('CA-12: tanques cheios nos km 1.000, 1.500 e 2.100 com 40 L e 50 L: 12,50 e 12,00 km/l', () => {
    const r = calcularEstatisticas(
      [ab('2026-03-01', 1000, 30), ab('2026-03-10', 1500, 40), ab('2026-03-20', 2100, 50)],
      periodo,
    );
    expect(r.segmentos.map((s) => [s.km, s.litrosMl, s.kmPorLitroCentesimos])).toEqual([
      [500, 40000, 1250],
      [600, 50000, 1200],
    ]);
  });

  test('o primeiro tanque cheio só marca o início: sozinho não gera segmento (CA-15)', () => {
    const r = calcularEstatisticas([ab('2026-03-01', 1000, 30)], periodo);
    expect(r.segmentos).toEqual([]);
    expect(r.totais.consumo).toBeNull();
    expect(r.totais.abastecimentos).toBe(1);
  });

  test('CA-13: o parcial entra nos litros do segmento e não gera segmento próprio', () => {
    const r = calcularEstatisticas(
      [
        ab('2026-03-01', 1000, 30),
        ab('2026-03-05', 1200, 20, { tanqueCheio: false }),
        ab('2026-03-10', 1500, 30),
      ],
      periodo,
    );
    expect(r.segmentos).toHaveLength(1);
    expect(r.segmentos[0]).toMatchObject({ km: 500, litrosMl: 50000, kmPorLitroCentesimos: 1000 });
  });

  test('parciais depois do último tanque cheio ficam em aberto e não entram no consumo', () => {
    const r = calcularEstatisticas(
      [
        ab('2026-03-01', 1000, 30),
        ab('2026-03-10', 1500, 40),
        ab('2026-03-15', 1700, 10, { tanqueCheio: false }),
      ],
      periodo,
    );
    expect(r.segmentos).toHaveLength(1);
    expect(r.totais.consumo?.litrosMl).toBe(40000);
  });

  test('os abastecimentos chegam fora de ordem: o cálculo ordena por data e, no empate, por km', () => {
    const r = calcularEstatisticas(
      [ab('2026-03-20', 2100, 50), ab('2026-03-01', 1000, 30), ab('2026-03-10', 1500, 40)],
      periodo,
    );
    expect(r.segmentos.map((s) => s.kmPorLitroCentesimos)).toEqual([1250, 1200]);
  });

  test('Q-3: segmento entre tanques de combustíveis diferentes não gera consumo (km e gasto continuam)', () => {
    const r = calcularEstatisticas(
      [
        ab('2026-03-01', 1000, 30, { combustivel: 'GASOLINA' }),
        ab('2026-03-10', 1500, 40, { combustivel: 'ETANOL' }),
        ab('2026-03-20', 2100, 50, { combustivel: 'ETANOL' }),
      ],
      periodo,
    );
    expect(r.segmentos.map((s) => s.kmPorLitroCentesimos)).toEqual([null, 1200]);
    expect(r.totais.consumo).toMatchObject({ km: 600, litrosMl: 50000 });
    expect(r.totais.kmRodados).toBe(1100);
  });
});

describe('totais do período', () => {
  test('CA-14: consumo ponderado do mês é 1.100 ÷ 90 = 12,22 km/l, não a média 12,25', () => {
    const r = calcularEstatisticas(
      [ab('2026-03-01', 1000, 30), ab('2026-03-10', 1500, 40), ab('2026-03-20', 2100, 50)],
      periodo,
    );
    expect(r.totais.consumo).toEqual({ km: 1100, litrosMl: 90000, kmPorLitroCentesimos: 1222, segmentos: 2 });
  });

  test('CA-15: sem dois tanques cheios no período o consumo é nulo, nunca zero', () => {
    const r = calcularEstatisticas(
      [ab('2026-03-01', 1000, 30), ab('2026-03-10', 1500, 40, { tanqueCheio: false })],
      periodo,
    );
    expect(r.totais.consumo).toBeNull();
  });

  test('CA-17: segmento de 28/11 a 03/12 conta inteiro em dezembro', () => {
    const dados = [ab('2026-11-28', 1000, 30), ab('2026-12-03', 1500, 40)];
    const dez = calcularEstatisticas(dados, { de: '2026-12-01', ate: '2026-12-31', agrupar: 'mes' });
    expect(dez.totais.consumo).toMatchObject({ km: 500, litrosMl: 40000, segmentos: 1 });
    const nov = calcularEstatisticas(dados, { de: '2026-11-01', ate: '2026-11-30', agrupar: 'mes' });
    expect(nov.totais.consumo).toBeNull();
    expect(nov.totais.abastecimentos).toBe(1);
  });

  test('CA-16: vale a data do abastecimento (28/12), não a competência de janeiro', () => {
    const r = calcularEstatisticas([ab('2026-12-28', 1000, 30)], {
      de: '2026-12-01',
      ate: '2026-12-31',
      agrupar: 'mes',
    });
    expect(r.totais.abastecimentos).toBe(1);
  });

  test('km rodados usam o abastecimento anterior mesmo antes do período; o primeiro do histórico não conta', () => {
    const dados = [
      ab('2026-11-20', 1000, 30),
      ab('2026-12-05', 1400, 20, { tanqueCheio: false }),
      ab('2026-12-20', 1900, 30),
    ];
    const dez = calcularEstatisticas(dados, { de: '2026-12-01', ate: '2026-12-31', agrupar: 'mes' });
    expect(dez.totais.kmRodados).toBe(900);
    const nov = calcularEstatisticas(dados, { de: '2026-11-01', ate: '2026-11-30', agrupar: 'mes' });
    expect(nov.totais.kmRodados).toBe(0);
  });

  test('gasto, litros, preço médio ponderado e custo por km', () => {
    const r = calcularEstatisticas(
      [
        ab('2026-03-01', 1000, 30, { valor: 18000 }),
        ab('2026-03-10', 1500, 40, { valor: 26000 }),
        ab('2026-03-20', 2100, 50, { valor: 35000 }),
      ],
      periodo,
    );
    expect(r.totais.gasto).toBe(79000);
    expect(r.totais.litrosMl).toBe(120000);
    // 79000 centavos ÷ 120 L = R$ 6,583 por litro (milésimos, arredondado).
    expect(r.totais.precoMedioLitroMilesimos).toBe(6583);
    // Só os dois abastecimentos que têm anterior: 61000 centavos ÷ 1100 km = R$ 0,555/km.
    expect(r.totais.custoPorKmMilesimos).toBe(555);
  });

  test('período vazio: zeros e nulos, sem erro (CA-19)', () => {
    const r = calcularEstatisticas([], periodo);
    expect(r.totais).toMatchObject({ abastecimentos: 0, gasto: 0, litrosMl: 0, kmRodados: 0, consumo: null });
    expect(r.totais.precoMedioLitroMilesimos).toBeNull();
    expect(r.totais.custoPorKmMilesimos).toBeNull();
    expect(r.serie).toEqual([]);
  });
});

describe('série por período', () => {
  const dados = [
    ab('2026-01-10', 1000, 30),
    ab('2026-02-10', 1500, 40),
    ab('2026-05-10', 2100, 50),
    ab('2026-05-25', 2600, 40),
  ];
  test('agrupa por mês, em ordem, pelo mês da data de quem fecha', () => {
    const r = calcularEstatisticas(dados, periodo);
    expect(r.serie.map((s) => [s.periodo, s.abastecimentos])).toEqual([
      ['2026-01', 1],
      ['2026-02', 1],
      ['2026-05', 2],
    ]);
    expect(r.serie[2]?.consumo).toMatchObject({ segmentos: 2 });
  });
  test('agrupa por trimestre e por ano', () => {
    const tri = calcularEstatisticas(dados, { ...periodo, agrupar: 'trimestre' });
    expect(tri.serie.map((s) => s.periodo)).toEqual(['2026-T1', '2026-T2']);
    const ano = calcularEstatisticas(dados, { ...periodo, agrupar: 'ano' });
    expect(ano.serie.map((s) => s.periodo)).toEqual(['2026']);
  });
});
