import { describe, expect, test } from 'bun:test';
import { acertoEntradaSchema } from './esquemas';

describe('acertoEntradaSchema (RF-ARE)', () => {
  test('aceita acerto válido com observação nula', () => {
    expect(acertoEntradaSchema.parse({ valor: 10000, data: '2026-12-10', sentido: 'RECEBIDO' })).toEqual({
      valor: 10000,
      data: '2026-12-10',
      sentido: 'RECEBIDO',
      observacao: null,
    });
  });
  test('valor zero é recusado com a mensagem padrão', () => {
    const r = acertoEntradaSchema.safeParse({ valor: 0, data: '2026-12-10', sentido: 'PAGO' });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('Informe um valor maior que zero.');
  });
  test('sentido desconhecido é recusado', () => {
    expect(
      acertoEntradaSchema.safeParse({ valor: 1, data: '2026-12-10', sentido: 'DEVOLVIDO' }).success,
    ).toBe(false);
  });
});
