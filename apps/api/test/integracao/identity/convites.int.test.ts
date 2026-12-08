import { describe, expect, test } from 'bun:test';
import type { BindParameters } from 'oracledb';
import { MailSenderNulo } from '../../../src/infra/mail/mail-nulo';
import type { Pool } from '../../../src/infra/oracle/pool';
import { AceitarConvite } from '../../../src/modules/identity/application/aceitar-convite';
import { ConsultarConvite } from '../../../src/modules/identity/application/consultar-convite';
import { CriarConvite } from '../../../src/modules/identity/application/criar-convite';
import type { ConviteEmitido } from '../../../src/modules/identity/application/emissao-convite';
import { ListarConvites } from '../../../src/modules/identity/application/listar-convites';
import { ReemitirConvite } from '../../../src/modules/identity/application/reemitir-convite';
import { RevogarConvite } from '../../../src/modules/identity/application/revogar-convite';
import type { MailSender } from '../../../src/modules/identity/domain/portas';
import { TokensOpacos } from '../../../src/modules/identity/infra/tokens-opacos';
import type { Result } from '../../../src/shared-kernel';
import { casoDeUso, ctxAnonimo, ctxDe, MailFalso, montarDepsDeTeste } from '../../support/identity';
import { obterOracleDeTeste } from '../../support/oracle';
import { relogioAjustavel } from '../../support/relogio';
import { criarUsuarioDeTeste } from '../../support/usuarios';

const DIA = 86_400_000;
const SENHA = 'senha-valida-123';

async function consultar<T extends object>(
  pool: Pool,
  sql: string,
  binds: BindParameters = {},
): Promise<T[]> {
  const cx = await pool.getConnection();
  try {
    return (await cx.execute<T>(sql, binds)).rows ?? [];
  } finally {
    await cx.close();
  }
}

function valor<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`falha inesperada: ${r.erro.code}`);
  return r.valor;
}

const codigo = (r: Result<unknown>) => (r.ok ? null : r.erro.code);
const tokenDoLink = (link: string) => link.split('/').at(-1) ?? '';
const emailUnico = () => `c-${crypto.randomUUID().slice(0, 8)}@exemplo.com`;

async function montar(opcoes: { mail?: MailSender } = {}) {
  const { pool } = await obterOracleDeTeste();
  const relogio = relogioAjustavel('2026-12-07T12:00:00Z');
  const mail = new MailFalso();
  const deps = montarDepsDeTeste(pool, relogio, { mail: opcoes.mail ?? mail });
  const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
  const ctxAdmin = ctxDe(admin);
  const criar = casoDeUso(CriarConvite, pool, deps);
  const aceitar = casoDeUso(AceitarConvite, pool, deps);
  const consultarConvite = casoDeUso(ConsultarConvite, pool, deps);
  return {
    pool,
    relogio,
    mail,
    admin,
    ctxAdmin,
    criar: (email: string, validadeDias = 7) => criar.rodar({ email, papel: 'USER', validadeDias }, ctxAdmin),
    listar: casoDeUso(ListarConvites, pool, deps),
    revogar: casoDeUso(RevogarConvite, pool, deps),
    reemitir: casoDeUso(ReemitirConvite, pool, deps),
    consultarConvite: (link: string) => consultarConvite.rodar({ token: tokenDoLink(link) }, ctxAnonimo()),
    aceitar: (link: string, nome = 'Nova', senha = SENHA) =>
      aceitar.rodar({ token: tokenDoLink(link), nome, senha, userAgent: null }, ctxAnonimo()),
    status: async (id: number) =>
      valor(await casoDeUso(ListarConvites, pool, deps).rodar(undefined, ctxAdmin)).find((c) => c.id === id)
        ?.status,
  };
}

describe('Convites (HU-03)', () => {
  test('HU-03 #1: cria pendente, e-mail normalizado, link com o token e só o hash no banco', async () => {
    const t = await montar();
    const emitido = valor(await t.criar('  Nova@Exemplo.com '.replace('Nova', `N${Date.now()}`)));
    const email = emitido.convite.email;
    expect(email).toBe(email.toLowerCase());
    expect(emitido.convite.status).toBe('PENDENTE');
    expect(emitido.convite.expiraEm).toEqual(new Date(t.relogio.agora().getTime() + 7 * DIA));
    expect(emitido.link.startsWith('http://app.teste/convite/')).toBe(true);

    const linhas = await consultar<{ TOKEN_HASH: string }>(
      t.pool,
      'SELECT token_hash FROM convite WHERE id = :id',
      { id: emitido.convite.id },
    );
    expect(linhas[0]?.TOKEN_HASH).toBe(new TokensOpacos().hash(tokenDoLink(emitido.link)));
    expect(linhas[0]?.TOKEN_HASH).not.toContain(tokenDoLink(emitido.link));
  });

  test('HU-03 #2: com SMTP, envia o link para o e-mail do convidado', async () => {
    const t = await montar();
    const email = emailUnico();
    const emitido = valor(await t.criar(email));
    expect(emitido.emailEnviado).toBe(true);
    expect(t.mail.enviados).toHaveLength(1);
    expect(t.mail.enviados[0]?.para).toBe(email);
    expect(t.mail.enviados[0]?.texto).toContain(emitido.link);
  });

  test('HU-03 #3: sem SMTP ou com envio falho, o convite fica e o link volta', async () => {
    const semSmtp = await montar({ mail: new MailSenderNulo() });
    const a = valor(await semSmtp.criar(emailUnico()));
    expect(a.emailEnviado).toBe(false);
    expect(a.link).toContain('/convite/');

    const quebrado: MailSender = {
      disponivel: true,
      enviar: async () => {
        throw new Error('smtp fora do ar');
      },
    };
    const comFalha = await montar({ mail: quebrado });
    const b = valor(await comFalha.criar(emailUnico()));
    expect(b.emailEnviado).toBe(false);
    expect(b.link).toContain('/convite/');
    expect(await comFalha.status(b.convite.id)).toBe('PENDENTE');
  });

  test('HU-03 #4: e-mail com conta ou com convite pendente é recusado', async () => {
    const t = await montar();
    const ana = await criarUsuarioDeTeste(t.pool, { email: emailUnico() });
    expect(codigo(await t.criar(ana.email.toUpperCase()))).toBe('EMAIL_JA_CADASTRADO');

    const email = emailUnico();
    valor(await t.criar(email));
    expect(codigo(await t.criar(email.toUpperCase()))).toBe('CONVITE_PENDENTE_EXISTENTE');
  });

  test('USER não cria convite: ACESSO_NEGADO e nenhuma linha nova', async () => {
    const t = await montar();
    const user = await criarUsuarioDeTeste(t.pool);
    const email = emailUnico();
    const { deps } = { deps: montarDepsDeTeste(t.pool, t.relogio) };
    const r = await casoDeUso(CriarConvite, t.pool, deps).rodar(
      { email, papel: 'USER', validadeDias: 7 },
      ctxDe(user),
    );
    expect(codigo(r)).toBe('ACESSO_NEGADO');
    expect(await consultar(t.pool, 'SELECT 1 FROM convite WHERE email = :email', { email })).toHaveLength(0);
  });

  test('HU-03 #5: revogar invalida o link; revogar de novo é recusado; inexistente é 404', async () => {
    const t = await montar();
    const emitido = valor(await t.criar(emailUnico()));
    const revogado = valor(await t.revogar.rodar({ conviteId: emitido.convite.id }, t.ctxAdmin));
    expect(revogado.status).toBe('REVOGADO');
    expect(codigo(await t.consultarConvite(emitido.link))).toBe('CONVITE_INVALIDO');
    expect(codigo(await t.revogar.rodar({ conviteId: emitido.convite.id }, t.ctxAdmin))).toBe(
      'CONVITE_NAO_PENDENTE',
    );
    expect(codigo(await t.revogar.rodar({ conviteId: 999_999_999 }, t.ctxAdmin))).toBe(
      'RECURSO_NAO_ENCONTRADO',
    );
  });

  test('HU-03 #6: reemitir convite expirado gera link novo e invalida o antigo; aceito não reemite', async () => {
    const t = await montar();
    const original = valor(await t.criar(emailUnico()));
    t.relogio.avancar(7 * DIA);
    expect(await t.status(original.convite.id)).toBe('EXPIRADO');

    const novo = valor(
      await t.reemitir.rodar({ conviteId: original.convite.id, validadeDias: 7 }, t.ctxAdmin),
    ) as ConviteEmitido;
    expect(novo.convite.status).toBe('PENDENTE');
    expect(novo.link).not.toBe(original.link);
    expect(codigo(await t.consultarConvite(original.link))).toBe('CONVITE_INVALIDO');
    expect(codigo(await t.consultarConvite(novo.link))).toBeNull();

    valor(await t.aceitar(novo.link));
    expect(
      codigo(await t.reemitir.rodar({ conviteId: original.convite.id, validadeDias: 7 }, t.ctxAdmin)),
    ).toBe('CONVITE_JA_ACEITO');
  });
});

describe('Aceite de convite (HU-04)', () => {
  test('HU-04 #1 e #2: consulta mostra e-mail e papel; aceite cria só usuário e parâmetros', async () => {
    const t = await montar();
    const email = emailUnico();
    const emitido = valor(await t.criar(email.toUpperCase()));
    expect(valor(await t.consultarConvite(emitido.link))).toEqual({ email, papel: 'USER' });

    const sessao = valor(await t.aceitar(emitido.link, ' Nova '));
    expect(sessao.usuario.email).toBe(email);
    expect(sessao.usuario.nome).toBe('Nova');
    expect(sessao.accessToken).not.toBe('');
    expect(await t.status(emitido.convite.id)).toBe('ACEITO');

    const id = sessao.usuario.id;
    expect(
      await consultar(t.pool, 'SELECT 1 FROM parametro_usuario WHERE usuario_id = :id', { id }),
    ).toHaveLength(1);
    for (const tabela of ['responsavel', 'meio_pagamento', 'categoria']) {
      expect(await consultar(t.pool, `SELECT 1 FROM ${tabela} WHERE usuario_id = :id`, { id })).toHaveLength(
        0,
      );
    }
    const eventos = await consultar<{ ATOR_ID: number }>(
      t.pool,
      "SELECT ator_id FROM auditoria WHERE acao = 'CONVITE_ACEITO' AND entidade_id = :id",
      { id: emitido.convite.id },
    );
    expect(eventos[0]?.ATOR_ID).toBe(id);
  });

  test('HU-04 #4: expirado, revogado ou já usado dão CONVITE_INVALIDO; senha curta mantém pendente', async () => {
    const t = await montar();
    const expirado = valor(await t.criar(emailUnico()));
    const revogado = valor(await t.criar(emailUnico()));
    const usado = valor(await t.criar(emailUnico()));
    valor(await t.revogar.rodar({ conviteId: revogado.convite.id }, t.ctxAdmin));
    valor(await t.aceitar(usado.link));
    expect(codigo(await t.aceitar(usado.link))).toBe('CONVITE_INVALIDO');
    expect(codigo(await t.aceitar(revogado.link))).toBe('CONVITE_INVALIDO');
    t.relogio.avancar(7 * DIA);
    expect(codigo(await t.aceitar(expirado.link))).toBe('CONVITE_INVALIDO');

    t.relogio.definir('2026-12-07T12:00:00Z');
    const fraco = valor(await t.criar(emailUnico()));
    expect(codigo(await t.aceitar(fraco.link, 'Nova', '123456789'))).toBe('SENHA_FRACA');
    expect(await t.status(fraco.convite.id)).toBe('PENDENTE');
  });

  test('Review Focus 4: dois aceites simultâneos criam exatamente um usuário', async () => {
    const t = await montar();
    const email = emailUnico();
    const emitido = valor(await t.criar(email));
    const resultados = await Promise.all([t.aceitar(emitido.link), t.aceitar(emitido.link)]);
    expect(resultados.filter((r) => r.ok)).toHaveLength(1);
    expect(resultados.map(codigo).filter(Boolean)).toEqual(['CONVITE_INVALIDO']);
    const linhas = await consultar<{ N: number }>(
      t.pool,
      'SELECT COUNT(*) AS n FROM usuario WHERE email = :email',
      {
        email,
      },
    );
    expect(linhas[0]?.N).toBe(1);
  });
});
