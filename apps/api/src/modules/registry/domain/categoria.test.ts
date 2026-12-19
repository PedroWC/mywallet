import { describe, expect, test } from 'bun:test';
import { validarCategoria } from './categoria';
import { CATEGORIAS_SUGERIDAS, NOME_CONTA_PROPRIA, nomeDoTitular } from './onboarding-padrao';

describe('validarCategoria', () => {
  test('apara o nome e mantém o grupo', () => {
    const r = validarCategoria({ nome: ' Mercado ', grupoOrcamento: 'NECESSIDADES', combustivel: false });
    expect(r.ok && r.valor).toEqual({ nome: 'Mercado', grupoOrcamento: 'NECESSIDADES', combustivel: false });
  });
  test('mantém a marca de combustível (funcionalidade 8)', () => {
    const r = validarCategoria({ nome: 'Gasolina', grupoOrcamento: null, combustivel: true });
    expect(r.ok && r.valor.combustivel).toBe(true);
  });
  test('nome vazio falha', () => {
    const r = validarCategoria({ nome: '', grupoOrcamento: null, combustivel: false });
    expect(!r.ok && r.erro.code).toBe('NOME_INVALIDO');
  });
});

describe('onboarding padrão', () => {
  test('nomeDoTitular limita a 80 e apara', () => {
    expect(nomeDoTitular(` ${'a'.repeat(100)}`)).toHaveLength(80);
  });
  test('12 categorias com nomes únicos sem caixa', () => {
    expect(CATEGORIAS_SUGERIDAS).toHaveLength(12);
    expect(new Set(CATEGORIAS_SUGERIDAS.map((c) => c.nome.toLowerCase())).size).toBe(12);
  });
  test('conta própria', () => {
    expect(NOME_CONTA_PROPRIA).toBe('Conta própria (Pix/débito)');
  });
});
