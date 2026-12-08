import { describe, expect, test } from 'bun:test';
import { meioPagamentoEntradaSchema, nomeCadastroSchema } from './esquemas';

describe('esquemas de registry', () => {
  test('RF-CAD: crédito exige os dois dias', () => {
    const r = meioPagamentoEntradaSchema.safeParse({ nome: 'C6', tipo: 'CREDITO' });
    expect(r.success).toBe(false);
    if (!r.success) {
      const campos = r.error.issues.map((i) => i.path[0]);
      expect(campos).toContain('diaFechamento');
      expect(campos).toContain('diaVencimento');
      expect(r.error.issues.every((i) => i.message === 'Informe o dia (1 a 31).')).toBe(true);
    }
  });
  test('dia 32 falha; Pix sem dias passa', () => {
    expect(
      meioPagamentoEntradaSchema.safeParse({
        nome: 'C6',
        tipo: 'CREDITO',
        diaFechamento: 32,
        diaVencimento: 5,
      }).success,
    ).toBe(false);
    const ok = meioPagamentoEntradaSchema.parse({ nome: 'Pix', tipo: 'PIX' });
    expect(ok.diaFechamento).toBeNull();
    expect(ok.diaVencimento).toBeNull();
  });
  test('nomeCadastroSchema apara', () => {
    expect(nomeCadastroSchema.parse('  Ana ')).toBe('Ana');
  });
});
