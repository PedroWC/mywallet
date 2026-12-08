import { expect, test } from 'bun:test';
import { ACOES_AUDITORIA } from './auditoria';

test('ações de auditoria: chave igual ao valor, formato e tamanho', () => {
  for (const [chave, valor] of Object.entries<string>(ACOES_AUDITORIA)) {
    expect(valor).toBe(chave);
    expect(valor.length).toBeLessThanOrEqual(60);
    expect(valor).toMatch(/^[A-Z_]+$/);
  }
});
