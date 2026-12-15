import { describe, expect, test } from 'bun:test';
import { mesVazio } from './mes-vazio';
import { resumoMes } from './testes-mes';

describe('mesVazio (S-04, RF-MES-07)', () => {
  const zerado = resumoMes({ receitas: 0, despesas: 0, aportes: 0, porMeio: [] });

  test('sem receitas, despesas, aportes nem meios: vazio', () => {
    expect(mesVazio(zerado)).toBe(true);
  });

  test('qualquer um dos quatro preenchido: não vazio', () => {
    expect(mesVazio({ ...zerado, receitas: 1 })).toBe(false);
    expect(mesVazio({ ...zerado, despesas: 1 })).toBe(false);
    expect(mesVazio({ ...zerado, aportes: 1 })).toBe(false);
    expect(mesVazio({ ...zerado, porMeio: [{ id: 1, nome: 'Pix', tipo: 'PIX', total: 0 }] })).toBe(false);
  });
});
