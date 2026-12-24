import { describe, expect, test } from 'bun:test';
import { carregarAmbiente } from './ambiente';

describe('carregarAmbiente', () => {
  test('aplica padrões', () => {
    const a = carregarAmbiente({ DATABASE_URL: 'postgres://u:p@h:5432/S', JWT_SECRET: 'x'.repeat(32) });
    expect(a.PORT).toBe(3000);
    expect(a.LOG_LEVEL).toBe('info');
    expect(a.TZ).toBe('America/Campo_Grande');
    expect(a.APP_URL).toBe('http://localhost:5173');
    expect(a.NODE_ENV).toBe('development');
  });

  test('lança listando DATABASE_URL ausente', () => {
    expect(() => carregarAmbiente({})).toThrow(/DATABASE_URL/);
  });

  test('não imprime valores inválidos', () => {
    let mensagem = '';
    try {
      carregarAmbiente({ DATABASE_URL: 'postgres://u:segredo@h/S', JWT_SECRET: 'x'.repeat(32), PORT: 'x' });
    } catch (e) {
      mensagem = (e as Error).message;
    }
    expect(mensagem).toContain('PORT');
    expect(mensagem).not.toContain('segredo');
  });
});

describe('carregarAmbiente: JWT e SMTP', () => {
  const base = { DATABASE_URL: 'postgres://u:p@h:5432/S', JWT_SECRET: 'x'.repeat(32) };

  test('JWT_SECRET com 31 caracteres lança sem vazar o valor', () => {
    let mensagem = '';
    try {
      carregarAmbiente({ ...base, JWT_SECRET: 'x'.repeat(31) });
    } catch (e) {
      mensagem = (e as Error).message;
    }
    expect(mensagem).toContain('JWT_SECRET');
    expect(mensagem).not.toContain('xxxx');
  });

  test('JWT_SECRET com 32 caracteres passa e SMTP_PORT padrão é 587', () => {
    const a = carregarAmbiente(base);
    expect(a.JWT_SECRET).toBe('x'.repeat(32));
    expect(a.SMTP_PORT).toBe(587);
  });

  test('string vazia vira undefined', () => {
    const a = carregarAmbiente({ ...base, SMTP_HOST: '', SMTP_USER: '' });
    expect(a.SMTP_HOST).toBeUndefined();
    expect(a.SMTP_USER).toBeUndefined();
  });

  test('SMTP_HOST sem SMTP_FROM lança citando SMTP_FROM', () => {
    expect(() => carregarAmbiente({ ...base, SMTP_HOST: 'smtp.x' })).toThrow(/SMTP_FROM/);
  });
});

describe('carregarAmbiente: LIMITE_LOGIN_TESTE', () => {
  const base = { DATABASE_URL: 'postgres://u:p@h:5432/S', JWT_SECRET: 'x'.repeat(32) };

  test('ausente ou vazia vira undefined', () => {
    expect(carregarAmbiente(base).LIMITE_LOGIN_TESTE).toBeUndefined();
    expect(carregarAmbiente({ ...base, LIMITE_LOGIN_TESTE: '' }).LIMITE_LOGIN_TESTE).toBeUndefined();
  });

  test('número inteiro positivo é convertido', () => {
    expect(carregarAmbiente({ ...base, LIMITE_LOGIN_TESTE: '1000' }).LIMITE_LOGIN_TESTE).toBe(1000);
  });

  test("'0' lança citando LIMITE_LOGIN_TESTE", () => {
    expect(() => carregarAmbiente({ ...base, LIMITE_LOGIN_TESTE: '0' })).toThrow(/LIMITE_LOGIN_TESTE/);
  });
});

describe('carregarAmbiente: LIMITE_REQUISICOES_TESTE', () => {
  const base = {
    DATABASE_URL: 'postgres://u:s@localhost/nao-usado',
    JWT_SECRET: 'segredo-de-teste-com-mais-de-32-caracteres',
    APP_URL: 'http://app.teste',
  };

  test('ausente ou vazia vale undefined', () => {
    expect(carregarAmbiente(base).LIMITE_REQUISICOES_TESTE).toBeUndefined();
    expect(
      carregarAmbiente({ ...base, LIMITE_REQUISICOES_TESTE: '' }).LIMITE_REQUISICOES_TESTE,
    ).toBeUndefined();
  });

  test("'1000' vira 1000", () => {
    expect(carregarAmbiente({ ...base, LIMITE_REQUISICOES_TESTE: '1000' }).LIMITE_REQUISICOES_TESTE).toBe(
      1000,
    );
  });

  test("'0' lança citando LIMITE_REQUISICOES_TESTE", () => {
    expect(() => carregarAmbiente({ ...base, LIMITE_REQUISICOES_TESTE: '0' })).toThrow(
      /LIMITE_REQUISICOES_TESTE/,
    );
  });
});

describe('T2-O6 CA-A03: limites do cadastro público', () => {
  const base = {
    DATABASE_URL: 'postgres://u:s@localhost/nao-usado',
    JWT_SECRET: 'x'.repeat(40),
    APP_URL: 'http://app.teste',
  };
  const padroes = {
    LIMITE_CADASTRO_IP_HORA: 5,
    LIMITE_CADASTRO_DOMINIO_HORA: 3,
    LIMITE_CADASTRO_PROVEDOR_HORA: 60,
    LIMITE_CADASTRO_EMAIL_DIA: 3,
    LIMITE_CONFIRMACAO_IP_HORA: 10,
  };

  test('ausentes ou vazias (como o compose as passa) valem os padrões', () => {
    const vazias = Object.fromEntries(Object.keys(padroes).map((k) => [k, '']));
    expect(carregarAmbiente(base)).toMatchObject(padroes);
    expect(carregarAmbiente({ ...base, ...vazias })).toMatchObject(padroes);
  });

  test('zero é recusado, citando a variável', () => {
    for (const nome of Object.keys(padroes)) {
      expect(() => carregarAmbiente({ ...base, [nome]: '0' })).toThrow(new RegExp(nome));
    }
  });
});
