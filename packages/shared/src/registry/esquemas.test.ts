import { describe, expect, test } from 'bun:test';
import { diaSchema, meioPagamentoEntradaSchema, nomeCadastroSchema, preferenciasSchema } from './esquemas';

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

describe('preferenciasSchema — percentuais 50/30/20 (RF-ORC)', () => {
  const base = {
    toleranciaDias: 3,
    fuso: 'America/Campo_Grande',
    modoOrcamento: true,
    incluirTerceirosNoSaldo: false,
    usarLlm: false,
  };
  test('50/30/20 passa; ausentes passam', () => {
    expect(
      preferenciasSchema.safeParse({ ...base, pctNecessidades: 50, pctDesejos: 30, pctPoupanca: 20 }).success,
    ).toBe(true);
    expect(preferenciasSchema.safeParse(base).success).toBe(true);
  });
  test('50/30/30 falha em pctNecessidades', () => {
    const r = preferenciasSchema.safeParse({ ...base, pctNecessidades: 50, pctDesejos: 30, pctPoupanca: 30 });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues[0]?.path[0]).toBe('pctNecessidades');
      expect(r.error.issues[0]?.message).toBe('Os percentuais precisam somar 100.');
    }
  });
  test('só alguns presentes falha; 30.5 falha', () => {
    expect(preferenciasSchema.safeParse({ ...base, pctNecessidades: 100 }).success).toBe(false);
    expect(
      preferenciasSchema.safeParse({ ...base, pctNecessidades: 50, pctDesejos: 30.5, pctPoupanca: 19.5 })
        .success,
    ).toBe(false);
  });
  test('diaSchema: tipo errado usa a mensagem de dia', () => {
    const r = diaSchema.safeParse('x');
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe('Use um dia entre 1 e 31.');
  });
});
