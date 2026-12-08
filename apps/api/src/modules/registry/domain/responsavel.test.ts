import { describe, expect, test } from 'bun:test';
import { verificarTitularProtegido } from './responsavel';

describe('verificarTitularProtegido (RN-CAD-01)', () => {
  test('titular é protegido', () => {
    const r = verificarTitularProtegido({ titular: true });
    expect(!r.ok && r.erro.code).toBe('TITULAR_PROTEGIDO');
    expect(!r.ok && r.erro.mensagem).toBe('O titular não pode ser excluído nem inativado.');
  });
  test('não titular passa', () => {
    expect(verificarTitularProtegido({ titular: false }).ok).toBe(true);
  });
});
