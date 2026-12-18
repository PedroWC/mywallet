import { describe, expect, test } from 'bun:test';
import {
  ESCOPOS_TOKEN_API as ESCOPOS_COMPARTILHADOS,
  VALIDADE_MAXIMA_DIAS_TOKEN_API as MAXIMO_COMPARTILHADO,
} from '@extrato/shared';
import {
  ESCOPOS_TOKEN_API,
  ehTokenApi,
  escopoInsuficiente,
  expiracaoDoTokenApi,
  montarTokenApi,
  PREFIXO_TOKEN_API,
  prefixoDeExibicao,
  statusDoTokenApi,
  type TokenApi,
  temEscopo,
  VALIDADE_MAXIMA_DIAS_TOKEN_API,
} from './token-api';

const expiraEm = new Date('2027-01-10T12:00:00Z');
const base: TokenApi = {
  id: 1,
  usuarioId: 7,
  nome: 'Agente do terminal',
  prefixo: 'ext_abcdefgh',
  tokenHash: 'h'.repeat(64),
  escopos: ['lancamentos:criar'],
  expiraEm,
  revogadoEm: null,
  ultimoUsoEm: null,
  criadoEm: new Date('2026-12-17T12:00:00Z'),
};

describe('statusDoTokenApi (CA-08)', () => {
  test('CA-08: ativo antes de expirar', () => {
    expect(statusDoTokenApi(base, new Date('2027-01-10T11:59:59Z'))).toBe('ATIVO');
  });
  test('CA-08: agora === expiraEm já é EXPIRADO', () => {
    expect(statusDoTokenApi(base, expiraEm)).toBe('EXPIRADO');
  });
  test('CA-08: revogado vence expirado', () => {
    const t = { ...base, revogadoEm: new Date('2026-12-18T00:00:00Z') };
    expect(statusDoTokenApi(t, new Date('2028-01-01T00:00:00Z'))).toBe('REVOGADO');
  });
});

describe('expiracaoDoTokenApi (CA-16)', () => {
  const agora = new Date('2026-12-17T12:00:00Z');
  test('CA-16: soma os dias a partir de agora', () => {
    const r = expiracaoDoTokenApi(agora, 30);
    expect(r.ok && r.valor).toEqual(new Date('2027-01-16T12:00:00Z'));
  });
  test('CA-16: aceita o máximo e recusa um dia a mais', () => {
    expect(expiracaoDoTokenApi(agora, VALIDADE_MAXIMA_DIAS_TOKEN_API).ok).toBe(true);
    const r = expiracaoDoTokenApi(agora, VALIDADE_MAXIMA_DIAS_TOKEN_API + 1);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro.code).toBe('TOKEN_API_VALIDADE_INVALIDA');
  });
  test.each([0, -1, 1.5, Number.NaN])('CA-16: recusa validade %p', (dias) => {
    expect(expiracaoDoTokenApi(agora, dias).ok).toBe(false);
  });
});

describe('formato do token', () => {
  test('montarTokenApi põe o prefixo ext_ e ehTokenApi reconhece', () => {
    const t = montarTokenApi('abc123');
    expect(t).toBe(`${PREFIXO_TOKEN_API}abc123`);
    expect(ehTokenApi(t)).toBe(true);
  });
  test('JWT e texto vazio não são token de API (CA-07)', () => {
    expect(ehTokenApi('eyJhbGciOiJIUzI1NiJ9.e30.x')).toBe(false);
    expect(ehTokenApi('')).toBe(false);
    expect(ehTokenApi('ext_')).toBe(false);
  });
  test('prefixoDeExibicao cabe em 12 caracteres e não revela o resto do segredo', () => {
    const t = montarTokenApi('abcdefghijklmnopqrstuvwxyz');
    const p = prefixoDeExibicao(t);
    expect(p).toBe('ext_abcdefgh');
    expect(p.length).toBeLessThanOrEqual(12);
  });
});

describe('escopos (CA-07)', () => {
  test('CA-07: temEscopo confere a lista do token', () => {
    expect(temEscopo(base, 'lancamentos:criar')).toBe(true);
    expect(temEscopo(base, 'cadastros:ler')).toBe(false);
  });
  test('CA-07: escopoInsuficiente é PROIBIDO com code estável', () => {
    const e = escopoInsuficiente();
    expect(e.tipo).toBe('PROIBIDO');
    expect(e.code).toBe('ESCOPO_INSUFICIENTE');
  });
});

test('as listas do domínio e do contrato compartilhado não divergem', () => {
  expect([...ESCOPOS_TOKEN_API]).toEqual([...ESCOPOS_COMPARTILHADOS]);
  expect(VALIDADE_MAXIMA_DIAS_TOKEN_API).toBe(MAXIMO_COMPARTILHADO);
});
