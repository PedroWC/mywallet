import { describe, expect, it } from 'bun:test';
import {
  aceitarConviteFormSchema,
  criarConviteSchema,
  emailSchema,
  paginacaoSchema,
  senhaSchema,
  tokenSchema,
} from './esquemas';

describe('emailSchema', () => {
  it('normaliza espaços e maiúsculas', () => {
    expect(emailSchema.parse('  Ana@Exemplo.COM ')).toBe('ana@exemplo.com');
  });
  it('rejeita e-mail incompleto', () => {
    expect(emailSchema.safeParse('ana@').success).toBe(false);
  });
});

describe('senhaSchema', () => {
  it('rejeita 9 caracteres com a mensagem literal', () => {
    const r = senhaSchema.safeParse('123456789');
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe('A senha precisa ter ao menos 10 caracteres.');
  });
  it('aceita 10 caracteres', () => {
    expect(senhaSchema.safeParse('1234567890').success).toBe(true);
  });
  it('rejeita 129 caracteres', () => {
    expect(senhaSchema.safeParse('x'.repeat(129)).success).toBe(false);
  });
});

describe('criarConviteSchema', () => {
  it('aplica padrões', () => {
    expect(criarConviteSchema.parse({ email: 'a@b.co' })).toEqual({
      email: 'a@b.co',
      papel: 'USER',
      validadeDias: 7,
    });
  });
  it('limita validadeDias a 1..30', () => {
    expect(criarConviteSchema.safeParse({ email: 'a@b.co', validadeDias: 0 }).success).toBe(false);
    expect(criarConviteSchema.safeParse({ email: 'a@b.co', validadeDias: 31 }).success).toBe(false);
    expect(criarConviteSchema.safeParse({ email: 'a@b.co', validadeDias: 1 }).success).toBe(true);
    expect(criarConviteSchema.safeParse({ email: 'a@b.co', validadeDias: 30 }).success).toBe(true);
  });
});

describe('tokenSchema', () => {
  it('aceita 43 caracteres base64url', () => {
    expect(tokenSchema.safeParse('A'.repeat(43)).success).toBe(true);
  });
  it('rejeita 42 caracteres e caractere inválido', () => {
    expect(tokenSchema.safeParse('A'.repeat(42)).success).toBe(false);
    expect(tokenSchema.safeParse(`${'A'.repeat(42)}+`).success).toBe(false);
  });
});

describe('aceitarConviteFormSchema', () => {
  it('falha quando a confirmação difere', () => {
    const r = aceitarConviteFormSchema.safeParse({
      nome: 'Ana',
      senha: 'senhaforte1',
      confirmacao: 'senhaforte2',
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['confirmacao']);
    expect(r.error?.issues[0]?.message).toBe('As senhas não conferem.');
  });
});

describe('paginacaoSchema', () => {
  it('aplica padrões', () => {
    expect(paginacaoSchema.parse({})).toEqual({ pagina: 1, tamanho: 20 });
  });
  it('rejeita tamanho 101', () => {
    expect(paginacaoSchema.safeParse({ tamanho: '101' }).success).toBe(false);
  });
});
