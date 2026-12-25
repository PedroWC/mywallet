import { describe, expect, it } from 'bun:test';
import {
  aceitarConviteFormSchema,
  aceitarConviteSchema,
  ajustarLimitesTokenSchema,
  alterarPapelSchema,
  criarConviteSchema,
  emailSchema,
  entrarNaListaDeEsperaSchema,
  excluirContaSchema,
  excluirUsuarioSchema,
  familiaSessaoSchema,
  loginEntradaSchema,
  paginacaoSchema,
  redefinirSenhaSchema,
  reemitirConviteSchema,
  senhaSchema,
  solicitarCadastroSchema,
  tokenSchema,
  trocarSenhaSchema,
} from './esquemas';

describe('emailSchema', () => {
  it('aceita só um endereço simples', () => {
    for (const c of [',', ';', '<', '>', '(', ')', '[', ']', ':', '"', '\\', '\u0000']) {
      expect(emailSchema.safeParse(`ana@exemplo.com${c}b`).success).toBe(false);
    }
    expect(emailSchema.safeParse("o'neil+x@sub.exemplo.com").success).toBe(true);
  });
  it('T2-O6 (A4): o cadastro público só aceita endereço em ASCII', () => {
    const pedido = (email: string) => entrarNaListaDeEsperaSchema.safeParse({ email }).success;
    expect(pedido('ana@exemplo.com')).toBe(true);
    expect(pedido('ana@ｅxemplo.com')).toBe(false);
    expect(pedido('joão@exemplo.com')).toBe(false);
  });
  it('normaliza espaços e maiúsculas', () => {
    expect(emailSchema.parse('  Ana@Exemplo.COM ')).toBe('ana@exemplo.com');
  });
  it('rejeita e-mail incompleto', () => {
    expect(emailSchema.safeParse('ana@').success).toBe(false);
  });
});

describe('T2-O6 CA-A02: e-mail dos pedidos públicos de cadastro', () => {
  it('recusa domínio com ponto sobrando, que escaparia da lista de descartáveis e dos limites', () => {
    for (const email of ['a@mailinator.com.', 'a@gmail.com..', 'a@.gmail.com', 'a@gmail..com']) {
      expect(entrarNaListaDeEsperaSchema.safeParse({ email }).success).toBe(false);
      expect(solicitarCadastroSchema.safeParse({ email }).success).toBe(false);
    }
    expect(solicitarCadastroSchema.parse({ email: ' Ana@Sub.Exemplo.com.br ' }).email).toBe(
      'ana@sub.exemplo.com.br',
    );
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

describe('mensagens em pt-BR', () => {
  const inglesPadrao = /^(Too |Invalid |Number |String )/;
  const mensagens = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
    r.error?.issues.map((i) => i.message) ?? [];

  const casos: [string, { success: boolean; error?: { issues: { message: string }[] } }, string][] = [
    [
      'e-mail longo',
      emailSchema.safeParse(`${'a'.repeat(250)}@b.co`),
      'O e-mail pode ter no máximo 254 caracteres.',
    ],
    [
      'senha longa no login',
      loginEntradaSchema.safeParse({ email: 'a@b.co', senha: 'x'.repeat(129) }),
      'A senha pode ter no máximo 128 caracteres.',
    ],
    [
      'senha atual longa',
      trocarSenhaSchema.safeParse({ senhaAtual: 'x'.repeat(129), novaSenha: 'x'.repeat(10) }),
      'A senha pode ter no máximo 128 caracteres.',
    ],
    ['token curto', tokenSchema.safeParse('abc'), 'Link ou código inválido.'],
    ['validade 0', reemitirConviteSchema.safeParse({ validadeDias: 0 }), 'A validade mínima é 1 dia.'],
    ['validade 31', reemitirConviteSchema.safeParse({ validadeDias: 31 }), 'A validade máxima é 30 dias.'],
    [
      'validade fracionada',
      reemitirConviteSchema.safeParse({ validadeDias: 1.5 }),
      'A validade deve ser um número inteiro de dias.',
    ],
    ['validade texto', reemitirConviteSchema.safeParse({ validadeDias: 'x' }), 'Informe a validade em dias.'],
    ['página 0', paginacaoSchema.safeParse({ pagina: '0' }), 'Página inválida.'],
    ['tamanho 101', paginacaoSchema.safeParse({ tamanho: '101' }), 'O tamanho máximo da página é 100.'],
    ['tamanho texto', paginacaoSchema.safeParse({ tamanho: 'abc' }), 'Tamanho de página inválido.'],
  ];

  for (const [nome, resultado, esperada] of casos) {
    it(`${nome}: mensagem literal em pt-BR`, () => {
      expect(resultado.success).toBe(false);
      expect(mensagens(resultado)).toContain(esperada);
      for (const m of mensagens(resultado)) expect(inglesPadrao.test(m)).toBe(false);
    });
  }
});

describe('erros de tipo e ausência em pt-BR', () => {
  const ingles = /(Invalid|expected|received|Required|Too (big|small)|must (be|contain))/i;
  const entradas: [string, { success: boolean; error?: { issues: { message: string }[] } }][] = [
    ['login {}', loginEntradaSchema.safeParse({})],
    ['login null', loginEntradaSchema.safeParse(null)],
    ['email número', emailSchema.safeParse(1)],
    ['email undefined', emailSchema.safeParse(undefined)],
    ['aceite sem senha', aceitarConviteSchema.safeParse({ nome: 'Ana' })],
    ['trocar senha {}', trocarSenhaSchema.safeParse({})],
    ['redefinir sem token', redefinirSenhaSchema.safeParse({ novaSenha: 'x'.repeat(10) })],
    ['papel inválido', alterarPapelSchema.safeParse({ papel: 'ROOT' })],
    ['papel ausente', alterarPapelSchema.safeParse({})],
    ['convite sem e-mail', criarConviteSchema.safeParse({})],
  ];
  for (const [nome, r] of entradas) {
    it(`${nome}: nenhuma mensagem em inglês`, () => {
      expect(r.success).toBe(false);
      const msgs = r.error?.issues.map((i) => i.message) ?? [];
      expect(msgs.length).toBeGreaterThan(0);
      for (const m of msgs) expect(ingles.test(m)).toBe(false);
    });
  }
  it('papel inválido tem a mensagem literal', () => {
    expect(alterarPapelSchema.safeParse({ papel: 'ROOT' }).error?.issues[0]?.message).toBe('Papel inválido.');
  });
});

describe('conta e sessões (Fase 5)', () => {
  it('excluirContaSchema exige a senha', () => {
    expect(excluirContaSchema.safeParse({ senha: '' }).error?.issues[0]?.message).toBe('Informe a senha.');
  });
  it('excluirUsuarioSchema normaliza o e-mail', () => {
    expect(excluirUsuarioSchema.parse({ email: ' Ana@X.dev ' })).toEqual({ email: 'ana@x.dev' });
  });
  it('familiaSessaoSchema recusa não-uuid', () => {
    expect(familiaSessaoSchema.safeParse('1').success).toBe(false);
    expect(familiaSessaoSchema.safeParse(crypto.randomUUID()).success).toBe(true);
  });
});

describe('ajustarLimitesTokenSchema (RN-USR-13)', () => {
  it('aceita valores inteiros positivos e null (volta ao padrão do papel)', () => {
    expect(ajustarLimitesTokenSchema.parse({ porMinuto: 50, porDia: null })).toEqual({
      porMinuto: 50,
      porDia: null,
    });
  });
  it.each([
    ['zero', { porMinuto: 0, porDia: 10 }],
    ['negativo', { porMinuto: 5, porDia: -1 }],
    ['decimal', { porMinuto: 1.5, porDia: 10 }],
    ['acima do teto por minuto', { porMinuto: 10_001, porDia: 10 }],
    ['acima do teto por dia', { porMinuto: 5, porDia: 1_000_001 }],
    ['campo ausente', { porMinuto: 5 }],
  ])('rejeita %s', (_nome, entrada) => {
    expect(ajustarLimitesTokenSchema.safeParse(entrada).success).toBe(false);
  });
});
