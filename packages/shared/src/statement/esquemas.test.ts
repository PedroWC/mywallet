import { describe, expect, test } from 'bun:test';
import { acaoItemSchema, camposImportacaoFaturaSchema, fecharFaturaSchema } from './esquemas';

describe('camposImportacaoFaturaSchema (RF-FAT, multipart em texto)', () => {
  test('converte o id e assume substituir=false', () => {
    expect(camposImportacaoFaturaSchema.parse({ meioPagamentoId: '3', competencia: '2026-12' })).toEqual({
      meioPagamentoId: 3,
      competencia: '2026-12',
      substituir: false,
    });
    expect(
      camposImportacaoFaturaSchema.parse({ meioPagamentoId: '3', competencia: '2026-12', substituir: 'true' })
        .substituir,
    ).toBe(true);
  });
  test('recusa id não numérico, competência inválida e senha vazia', () => {
    expect(
      camposImportacaoFaturaSchema.safeParse({ meioPagamentoId: 'x', competencia: '2026-12' }).success,
    ).toBe(false);
    expect(
      camposImportacaoFaturaSchema.safeParse({ meioPagamentoId: '3', competencia: '2026-13' }).success,
    ).toBe(false);
    expect(
      camposImportacaoFaturaSchema.safeParse({ meioPagamentoId: '3', competencia: '2026-12', senha: '' })
        .success,
    ).toBe(false);
  });
});

describe('acaoItemSchema (UC de conferência)', () => {
  test('CRIAR_LANCAMENTO traz defaults nulos', () => {
    expect(acaoItemSchema.parse({ acao: 'CRIAR_LANCAMENTO', responsavelId: 1 })).toMatchObject({
      categoriaId: null,
      observacao: null,
    });
  });
  test('AJUSTAR exige ao menos um campo', () => {
    expect(acaoItemSchema.safeParse({ acao: 'AJUSTAR', campos: [] }).success).toBe(false);
    expect(acaoItemSchema.safeParse({ acao: 'AJUSTAR', campos: ['VALOR', 'DATA'] }).success).toBe(true);
  });
  test('IGNORAR com nota em branco vira null', () => {
    expect(acaoItemSchema.parse({ acao: 'IGNORAR', nota: '  ' })).toEqual({ acao: 'IGNORAR', nota: null });
  });
  test('ação desconhecida falha; CONFIRMAR, VINCULAR e DESFAZER passam', () => {
    expect(acaoItemSchema.safeParse({ acao: 'APAGAR' }).success).toBe(false);
    expect(acaoItemSchema.safeParse({ acao: 'CONFIRMAR' }).success).toBe(true);
    expect(acaoItemSchema.safeParse({ acao: 'VINCULAR', lancamentoId: 5 }).success).toBe(true);
    expect(acaoItemSchema.safeParse({ acao: 'DESFAZER' }).success).toBe(true);
  });
});

describe('fecharFaturaSchema', () => {
  test('nota é opcional e limitada a 500', () => {
    expect(fecharFaturaSchema.parse({})).toEqual({ nota: null });
    expect(fecharFaturaSchema.safeParse({ nota: 'a'.repeat(501) }).success).toBe(false);
  });
});
