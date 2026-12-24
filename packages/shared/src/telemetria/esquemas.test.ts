import { describe, expect, test } from 'bun:test';
import { erroClienteSchema, normalizarRota } from './esquemas';

const ID = '0b9f6c64-5b61-4a4f-8d0e-1e0d2f3a4b5c';
const base = { id: ID, mensagem: 'x', origem: 'excecao' } as const;

describe('normalizarRota (M-14, CA-22)', () => {
  test('tira a query string e o hash', () => {
    expect(normalizarRota('/lancamentos?mes=2026-12#topo')).toBe('/lancamentos');
  });
  test('troca segmento numérico e UUID por :id', () => {
    expect(normalizarRota('/lancamentos/123?mes=2026-12')).toBe('/lancamentos/:id');
    expect(normalizarRota(`/faturas/${ID}/itens/7`)).toBe('/faturas/:id/itens/:id');
  });
  test('T2-O6: troca o token dos links de uso único por :token', () => {
    const token = `${'aB3_-'.repeat(8)}xyz`;
    for (const rota of ['confirmar-cadastro', 'convite', 'redefinir-senha']) {
      expect(normalizarRota(`/${rota}/${token}`)).toBe(`/${rota}/:token`);
    }
  });
  test('mantém a raiz e segmentos de texto', () => {
    expect(normalizarRota('/')).toBe('/');
    expect(normalizarRota('/mes/anual')).toBe('/mes/anual');
  });
  test('aceita URL completa e usa só o caminho', () => {
    expect(normalizarRota('https://x.dev/lancamentos/9?q=1')).toBe('/lancamentos/:id');
  });
  test('limita a 200 caracteres', () => {
    expect(normalizarRota(`/${'a'.repeat(500)}`).length).toBe(200);
  });
});

describe('erroClienteSchema (M-14)', () => {
  test('CA-16: trunca mensagem (500), pilha (4000), rota (200), requestId (64) e versão (40)', () => {
    const r = erroClienteSchema.parse({
      ...base,
      mensagem: 'm'.repeat(5000),
      pilha: 'p'.repeat(50_000),
      rota: `/${'r'.repeat(900)}`,
      requestId: 'q'.repeat(300),
      versaoApp: 'v'.repeat(300),
    });
    expect(r.mensagem).toHaveLength(500);
    expect(r.pilha).toHaveLength(4000);
    expect(r.rota).toHaveLength(200);
    expect(r.requestId).toHaveLength(64);
    expect(r.versaoApp).toHaveLength(40);
  });

  test('remove byte nulo (o PostgreSQL recusa texto com \\u0000)', () => {
    const r = erroClienteSchema.parse({ ...base, mensagem: 'a\u0000b', pilha: '\u0000x' });
    expect(r.mensagem).toBe('ab');
    expect(r.pilha).toBe('x');
  });

  test('mensagem vazia (ou só espaço) é recusada', () => {
    expect(erroClienteSchema.safeParse({ ...base, mensagem: '   ' }).success).toBe(false);
    expect(erroClienteSchema.safeParse({ ...base, mensagem: '\u0000' }).success).toBe(false);
  });

  test('recusa id que não é UUID, origem desconhecida e statusHttp fora de 100..599', () => {
    expect(erroClienteSchema.safeParse({ ...base, id: 'abc' }).success).toBe(false);
    expect(erroClienteSchema.safeParse({ ...base, origem: 'outra' }).success).toBe(false);
    expect(erroClienteSchema.safeParse({ ...base, statusHttp: 99 }).success).toBe(false);
    expect(erroClienteSchema.safeParse({ ...base, statusHttp: 500 }).success).toBe(true);
  });

  test('normaliza a rota ao validar e ignora campos desconhecidos', () => {
    const r = erroClienteSchema.parse({ ...base, rota: '/lancamentos/123?x=1', extra: 'ignorado' });
    expect(r.rota).toBe('/lancamentos/:id');
    expect('extra' in r).toBe(false);
  });

  test('ocorridoEm é opcional e precisa ser data ISO', () => {
    expect(erroClienteSchema.safeParse({ ...base }).success).toBe(true);
    expect(erroClienteSchema.safeParse({ ...base, ocorridoEm: '2026-12-18T14:03:21.000Z' }).success).toBe(
      true,
    );
    expect(erroClienteSchema.safeParse({ ...base, ocorridoEm: 'ontem' }).success).toBe(false);
  });
});
