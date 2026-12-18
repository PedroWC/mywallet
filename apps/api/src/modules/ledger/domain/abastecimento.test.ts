import { describe, expect, test } from 'bun:test';
import { derivarLitrosMl, montarAbastecimento, verificarOdometro } from './abastecimento';

// Funcionalidade 8, F2 (RN-VEI-02..04, CA-05..CA-07).
describe('derivarLitrosMl (CA-05)', () => {
  test('R$ 200,00 a R$ 5,899 dá 33,904 L', () => {
    expect(derivarLitrosMl(20000, 5899)).toBe(33904);
  });
  test('arredonda para o mililitro mais próximo (meio sobe)', () => {
    expect(derivarLitrosMl(1, 2000)).toBe(5); // 10000 ÷ 2000 = 5 ml, exato
    expect(derivarLitrosMl(15, 4000)).toBe(38); // 37,5 → 38
  });
  test('usa só inteiros: valor grande não perde precisão', () => {
    expect(derivarLitrosMl(99_999_999, 5899)).toBe(Math.round((99_999_999 * 10000) / 5899));
  });
});

describe('montarAbastecimento', () => {
  const base = { veiculoId: 1, odometroKm: 45000, precoLitro: 5899, tanqueCheio: true } as const;
  test('CA-05: litros derivados, combustível do veículo e tanque cheio por padrão', () => {
    const r = montarAbastecimento(base, { valor: 20000, combustivelPadrao: 'ETANOL' });
    expect(r).toEqual({
      veiculoId: 1,
      odometroKm: 45000,
      precoLitroMilesimos: 5899,
      litrosMl: 33904,
      combustivel: 'ETANOL',
      tanqueCheio: true,
    });
  });
  test('CA-06: litros informados prevalecem sobre o derivado; combustível informado também', () => {
    const r = montarAbastecimento(
      { ...base, litros: 33900, combustivel: 'GNV', tanqueCheio: false },
      { valor: 20000, combustivelPadrao: 'ETANOL' },
    );
    expect(r).toMatchObject({ litrosMl: 33900, combustivel: 'GNV', tanqueCheio: false });
  });
  test('valor muito baixo para o preço: litros derivados 0 viram 1 ml (a coluna exige > 0)', () => {
    const r = montarAbastecimento(
      { ...base, precoLitro: 99999 },
      { valor: 1, combustivelPadrao: 'GASOLINA' },
    );
    expect(r.litrosMl).toBe(1);
  });
});

describe('verificarOdometro (CA-07, RN-VEI-04)', () => {
  const v = (data: string, odometroKm: number) => ({ data, odometroKm });
  test('sem vizinhos, aceita', () => {
    expect(verificarOdometro(v('2026-12-10', 100), { anterior: null, proximo: null }).ok).toBe(true);
  });
  test('maior que o anterior e menor que o seguinte, aceita (retroativo que encaixa)', () => {
    const r = verificarOdometro(v('2026-12-05', 45300), {
      anterior: v('2026-12-01', 45000),
      proximo: v('2026-12-10', 45600),
    });
    expect(r.ok).toBe(true);
  });
  test('data posterior ao de 45.600 com km 45.300 é ODOMETRO_INCOERENTE com os vizinhos na mensagem', () => {
    const r = verificarOdometro(v('2026-12-20', 45300), { anterior: v('2026-12-10', 45600), proximo: null });
    expect(!r.ok && r.erro.code).toBe('ODOMETRO_INCOERENTE');
    expect(!r.ok && r.erro.tipo).toBe('REGRA');
    expect(!r.ok && r.erro.mensagem).toContain('45.600');
  });
  test('km igual ao do anterior é incoerente (precisa crescer)', () => {
    const r = verificarOdometro(v('2026-12-20', 45600), { anterior: v('2026-12-10', 45600), proximo: null });
    expect(r.ok).toBe(false);
  });
  test('km maior ou igual ao do seguinte é incoerente', () => {
    const r = verificarOdometro(v('2026-12-05', 45600), { anterior: null, proximo: v('2026-12-10', 45600) });
    expect(!r.ok && r.erro.mensagem).toContain('45.600');
  });
});
