import { describe, expect, test } from 'bun:test';
import { carregarAmbiente } from './ambiente';

describe('carregarAmbiente', () => {
  test('aplica padrões', () => {
    const a = carregarAmbiente({ DATABASE_URL: 'oracle://u:p@h:1521/S' });
    expect(a.PORT).toBe(3000);
    expect(a.LOG_LEVEL).toBe('info');
    expect(a.TZ).toBe('America/Campo_Grande');
    expect(a.APP_URL).toBe('http://localhost:5173');
    expect(a.NODE_ENV).toBe('development');
  });

  test('lança listando DATABASE_URL ausente', () => {
    expect(() => carregarAmbiente({})).toThrow(/DATABASE_URL/);
  });

  test('não imprime valores inválidos', () => {
    let mensagem = '';
    try {
      carregarAmbiente({ DATABASE_URL: 'oracle://u:segredo@h/S', PORT: 'x' });
    } catch (e) {
      mensagem = (e as Error).message;
    }
    expect(mensagem).toContain('PORT');
    expect(mensagem).not.toContain('segredo');
  });
});
