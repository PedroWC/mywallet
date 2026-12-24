import { describe, expect, test } from 'bun:test';
import type { Pool } from '../../../src/infra/postgres/pool';
import { AjustarLimitesToken } from '../../../src/modules/identity/application/ajustar-limites-token';
import { AlterarPapel } from '../../../src/modules/identity/application/alterar-papel';
import { BloquearUsuario } from '../../../src/modules/identity/application/bloquear-usuario';
import { CriarPrimeiroAdmin } from '../../../src/modules/identity/application/criar-primeiro-admin';
import { DesbloquearUsuario } from '../../../src/modules/identity/application/desbloquear-usuario';
import { Entrar } from '../../../src/modules/identity/application/entrar';
import { GerarLinkRedefinicao } from '../../../src/modules/identity/application/gerar-link-redefinicao';
import { ListarAuditoria } from '../../../src/modules/identity/application/listar-auditoria';
import { ListarUsuarios } from '../../../src/modules/identity/application/listar-usuarios';
import { RedefinirSenha } from '../../../src/modules/identity/application/redefinir-senha';
import { RenovarSessao } from '../../../src/modules/identity/application/renovar-sessao';
import type { Result } from '../../../src/shared-kernel';
import {
  casoDeUso,
  ctxAnonimo,
  ctxDe,
  MailFalso,
  MailTravado,
  montarDepsDeTeste,
} from '../../support/identity';
import { consultar, inserir, obterBancoDeTeste } from '../../support/postgres';
import { relogioAjustavel } from '../../support/relogio';
import { criarUsuarioDeTeste } from '../../support/usuarios';

const sql = <T extends object>(pool: Pool, texto: string, binds: Record<string, unknown> = {}) =>
  consultar<T>(pool, texto, binds);

const codigo = (r: Result<unknown>) => (r.ok ? null : r.erro.code);

function valor<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`falha inesperada: ${r.erro.code}`);
  return r.valor;
}

/** O link que volta para o ADMIN; para os outros papéis ele é nulo (RN-PAP-03). */
function linkDe(r: { link: string | null }): string {
  if (r.link === null) throw new Error('resposta sem link');
  return r.link;
}

async function montar() {
  const { pool } = await obterBancoDeTeste();
  const relogio = relogioAjustavel('2026-12-07T12:00:00Z');
  const mail = new MailFalso();
  const deps = montarDepsDeTeste(pool, relogio, { mail });
  // Nenhum admin ativo além dos criados pelo teste (a contagem de admins vale para o banco todo).
  await sql(pool, "UPDATE usuario SET status = 'BLOQUEADO' WHERE papel = 'ADMIN'");
  const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
  return {
    pool,
    relogio,
    mail,
    admin,
    ctxAdmin: ctxDe(admin),
    bloquear: casoDeUso(BloquearUsuario, pool, deps),
    desbloquear: casoDeUso(DesbloquearUsuario, pool, deps),
    papel: casoDeUso(AlterarPapel, pool, deps),
    limites: casoDeUso(AjustarLimitesToken, pool, deps),
    listar: casoDeUso(ListarUsuarios, pool, deps),
    link: casoDeUso(GerarLinkRedefinicao, pool, deps),
    auditoria: casoDeUso(ListarAuditoria, pool, deps),
    entrar: casoDeUso(Entrar, pool, deps),
    renovar: casoDeUso(RenovarSessao, pool, deps),
    redefinir: casoDeUso(RedefinirSenha, pool, deps),
    primeiroAdmin: casoDeUso(CriarPrimeiroAdmin, pool, deps),
  };
}

const login = (m: Awaited<ReturnType<typeof montar>>, u: { email: string; senha: string }) =>
  m.entrar.rodar({ email: u.email, senha: u.senha, userAgent: 'teste' }, ctxAnonimo());

function desfecho(r: Awaited<ReturnType<typeof login>>) {
  const v = valor(r);
  return v.tipo === 'SUCESSO'
    ? { tipo: v.tipo, refresh: v.valor.refreshToken }
    : { tipo: v.tipo, codigo: v.erro.code };
}

describe('Bloquear e desbloquear (HU-05)', () => {
  test('HU-05 #1 / RN-USR-06: bloquear revoga sessões e links pendentes e impede o login', async () => {
    const m = await montar();
    const u = await criarUsuarioDeTeste(m.pool);
    const sessao = desfecho(await login(m, u));
    expect(sessao.tipo).toBe('SUCESSO');
    const link = linkDe(valor(await m.link.rodar({ usuarioId: u.id }, m.ctxAdmin)));

    const r = valor(await m.bloquear.rodar({ usuarioId: u.id }, m.ctxAdmin));
    expect(r.alterado).toBe(true);
    expect(r.usuario.status).toBe('BLOQUEADO');

    const [linha] = await sql<{ STATUS: string }>(m.pool, 'SELECT status FROM usuario WHERE id = :id', {
      id: u.id,
    });
    expect(linha?.STATUS).toBe('BLOQUEADO');
    const renovado = valor(
      await m.renovar.rodar({ refreshToken: sessao.refresh as string, userAgent: null }, ctxAnonimo()),
    );
    expect(renovado.tipo === 'RECUSADO' && renovado.erro.code).toBe('SESSAO_INVALIDA');
    expect(desfecho(await login(m, u))).toEqual({ tipo: 'RECUSADO', codigo: 'CONTA_SUSPENSA' });

    // O link de redefinição pendente também morreu.
    const redefinida = await m.redefinir.rodar(
      { token: link.split('/').at(-1) ?? '', novaSenha: 'outra-senha-123' },
      ctxAnonimo(),
    );
    expect(codigo(redefinida)).toBe('LINK_INVALIDO');
  });

  test('bloquear usuário já bloqueado não altera nem audita', async () => {
    const m = await montar();
    const u = await criarUsuarioDeTeste(m.pool);
    await m.bloquear.rodar({ usuarioId: u.id }, m.ctxAdmin);
    const r = valor(await m.bloquear.rodar({ usuarioId: u.id }, m.ctxAdmin));
    expect(r.alterado).toBe(false);
    const eventos = await sql(
      m.pool,
      "SELECT id FROM auditoria WHERE acao = 'USUARIO_BLOQUEADO' AND alvo_id = :id",
      {
        id: u.id,
      },
    );
    expect(eventos).toHaveLength(1);
  });

  test('HU-05 #2: desbloquear devolve o acesso com a mesma senha', async () => {
    const m = await montar();
    const u = await criarUsuarioDeTeste(m.pool);
    await m.bloquear.rodar({ usuarioId: u.id }, m.ctxAdmin);
    const r = valor(await m.desbloquear.rodar({ usuarioId: u.id }, m.ctxAdmin));
    expect(r).toMatchObject({ alterado: true, usuario: { status: 'ATIVO' } });
    expect(desfecho(await login(m, u)).tipo).toBe('SUCESSO');
    const outra = valor(await m.desbloquear.rodar({ usuarioId: u.id }, m.ctxAdmin));
    expect(outra.alterado).toBe(false);
  });

  test('usuário inexistente: RECURSO_NAO_ENCONTRADO', async () => {
    const m = await montar();
    expect(codigo(await m.bloquear.rodar({ usuarioId: 999_999_999 }, m.ctxAdmin))).toBe(
      'RECURSO_NAO_ENCONTRADO',
    );
    expect(codigo(await m.link.rodar({ usuarioId: 999_999_999 }, m.ctxAdmin))).toBe('RECURSO_NAO_ENCONTRADO');
  });
});

describe('Último administrador (RN-USR-07)', () => {
  test('HU-05 #3: único admin ativo não se bloqueia nem se rebaixa; com dois, rebaixar um funciona', async () => {
    const m = await montar();
    expect(codigo(await m.bloquear.rodar({ usuarioId: m.admin.id }, m.ctxAdmin))).toBe('ULTIMO_ADMIN');
    expect(codigo(await m.papel.rodar({ usuarioId: m.admin.id, papel: 'USER' }, m.ctxAdmin))).toBe(
      'ULTIMO_ADMIN',
    );

    const outro = await criarUsuarioDeTeste(m.pool, { papel: 'ADMIN' });
    const r = valor(await m.papel.rodar({ usuarioId: outro.id, papel: 'USER' }, m.ctxAdmin));
    expect(r).toMatchObject({ alterado: true, usuario: { papel: 'USER' } });
    const [evento] = await sql<{ DETALHE: string }>(
      m.pool,
      "SELECT detalhe FROM auditoria WHERE acao = 'USUARIO_PAPEL_ALTERADO' AND alvo_id = :id",
      { id: outro.id },
    );
    expect(JSON.parse(evento?.DETALHE ?? '{}')).toEqual({
      de: 'ADMIN',
      para: 'USER',
      papelDoAtor: 'ADMIN',
    });

    const mesmo = valor(await m.papel.rodar({ usuarioId: outro.id, papel: 'USER' }, m.ctxAdmin));
    expect(mesmo.alterado).toBe(false);
    const promovido = valor(await m.papel.rodar({ usuarioId: outro.id, papel: 'ADMIN' }, m.ctxAdmin));
    expect(promovido.alterado).toBe(true);
  });

  test('Review Focus 3: dois admins se bloqueando em paralelo (5 corridas), um passa e um admin continua ativo', async () => {
    const m = await montar();
    for (let i = 0; i < 5; i++) {
      await sql(m.pool, "UPDATE usuario SET status = 'BLOQUEADO' WHERE papel = 'ADMIN'");
      const a = await criarUsuarioDeTeste(m.pool, { papel: 'ADMIN' });
      const b = await criarUsuarioDeTeste(m.pool, { papel: 'ADMIN' });
      const resultados = await Promise.all([
        m.bloquear.rodar({ usuarioId: b.id }, ctxDe(a)),
        m.bloquear.rodar({ usuarioId: a.id }, ctxDe(b)),
      ]);
      expect(resultados.filter((r) => r.ok)).toHaveLength(1);
      expect(resultados.filter((r) => codigo(r) === 'ULTIMO_ADMIN')).toHaveLength(1);
      const [ativos] = await sql<{ N: number }>(
        m.pool,
        "SELECT COUNT(*) AS n FROM usuario WHERE papel = 'ADMIN' AND status = 'ATIVO'",
      );
      expect(ativos?.N).toBe(1);
    }
  });
});

describe('T2-O8 papéis: sobre quem se age (RN-PAP-02 a 05)', () => {
  const estado = async (m: Awaited<ReturnType<typeof montar>>, id: number) => ({
    conta: await sql(m.pool, 'SELECT papel, status, falhas_login FROM usuario WHERE id = :id', { id }),
    tokens: await sql(m.pool, 'SELECT id, usado_em FROM reset_senha_token WHERE usuario_id = :id', { id }),
    eventos: await sql(m.pool, 'SELECT id FROM auditoria WHERE alvo_id = :id', { id }),
  });

  test('T2-O8 CA-P02: SUPORTE não age sobre conta administrativa, nem a própria, e nada muda', async () => {
    const m = await montar();
    const suporte = await criarUsuarioDeTeste(m.pool, { papel: 'SUPORTE' });
    const alvos = [
      { ...suporte, rotulo: 'a própria' },
      { ...m.admin, rotulo: 'ADMIN' },
      { ...(await criarUsuarioDeTeste(m.pool, { papel: 'SUPORTE' })), rotulo: 'SUPORTE' },
      { ...(await criarUsuarioDeTeste(m.pool, { papel: 'FINANCEIRO' })), rotulo: 'FINANCEIRO' },
      // Já no estado pedido: o atalho "nada a fazer" não pode responder no lugar da recusa.
      {
        ...(await criarUsuarioDeTeste(m.pool, { papel: 'FINANCEIRO', status: 'BLOQUEADO' })),
        rotulo: 'FINANCEIRO bloqueado',
      },
    ];
    for (const alvo of alvos) {
      const antes = await estado(m, alvo.id);
      for (const acao of [m.bloquear, m.desbloquear, m.link]) {
        const r = await acao.rodar({ usuarioId: alvo.id }, ctxDe(suporte));
        expect(codigo(r), `${acao.constructor.name} em ${alvo.rotulo}`).toBe('ACESSO_NEGADO');
      }
      expect(await estado(m, alvo.id), alvo.rotulo).toEqual(antes);
    }
    expect(m.mail.enviados).toHaveLength(0);
  });

  test('T2-O8 CA-P02: SUPORTE bloqueia e desbloqueia um USER; conta inexistente segue 404', async () => {
    const m = await montar();
    const ctx = ctxDe(await criarUsuarioDeTeste(m.pool, { papel: 'SUPORTE' }));
    const u = await criarUsuarioDeTeste(m.pool);
    expect(valor(await m.bloquear.rodar({ usuarioId: u.id }, ctx)).usuario.status).toBe('BLOQUEADO');
    expect(valor(await m.desbloquear.rodar({ usuarioId: u.id }, ctx)).usuario.status).toBe('ATIVO');
    expect(codigo(await m.bloquear.rodar({ usuarioId: 999_999_999 }, ctx))).toBe('RECURSO_NAO_ENCONTRADO');
  });

  test('T2-O8 CA-P03: a redefinição pedida pelo SUPORTE vai por e-mail e o link não volta', async () => {
    const m = await montar();
    const suporte = await criarUsuarioDeTeste(m.pool, { papel: 'SUPORTE' });
    const u = await criarUsuarioDeTeste(m.pool);
    const r = valor(await m.link.rodar({ usuarioId: u.id }, ctxDe(suporte)));
    expect(r.emailEnviado).toBe(true);
    expect(r.link).toBeNull();
    expect(JSON.stringify(r)).not.toContain('redefinir-senha');
    expect(m.mail.enviados.at(-1)).toMatchObject({ para: u.email });
    expect(m.mail.enviados.at(-1)?.texto).toContain('/redefinir-senha/');
  });

  test('T2-O8 CA-P03: sem SMTP, o SUPORTE recebe 409, nenhum token nasce e o pendente continua valendo', async () => {
    const m = await montar();
    const suporte = await criarUsuarioDeTeste(m.pool, { papel: 'SUPORTE' });
    const u = await criarUsuarioDeTeste(m.pool);
    valor(await m.link.rodar({ usuarioId: u.id }, m.ctxAdmin));
    const antes = await estado(m, u.id);
    m.mail.disponivel = false;
    const r = await m.link.rodar({ usuarioId: u.id }, ctxDe(suporte));
    expect(!r.ok && [r.erro.tipo, r.erro.code]).toEqual(['CONFLITO', 'EMAIL_NAO_CONFIGURADO']);
    expect(await estado(m, u.id)).toEqual(antes);
  });

  test('T2-O8 CA-P04: o último ADMIN não vira nenhum outro papel', async () => {
    const m = await montar();
    for (const papel of ['SUPORTE', 'FINANCEIRO', 'USER'] as const) {
      expect(codigo(await m.papel.rodar({ usuarioId: m.admin.id, papel }, m.ctxAdmin)), papel).toBe(
        'ULTIMO_ADMIN',
      );
    }
  });

  test('T2-O8 CA-P04: dois rebaixamentos simultâneos dos dois últimos deixam um ADMIN', async () => {
    const m = await montar();
    for (let i = 0; i < 5; i++) {
      await sql(m.pool, "UPDATE usuario SET status = 'BLOQUEADO' WHERE papel = 'ADMIN'");
      const a = await criarUsuarioDeTeste(m.pool, { papel: 'ADMIN' });
      const b = await criarUsuarioDeTeste(m.pool, { papel: 'ADMIN' });
      const rs = await Promise.all([
        m.papel.rodar({ usuarioId: b.id, papel: 'SUPORTE' }, ctxDe(a)),
        m.papel.rodar({ usuarioId: a.id, papel: 'FINANCEIRO' }, ctxDe(b)),
      ]);
      expect(rs.map(codigo).sort()).toEqual(['ULTIMO_ADMIN', null].sort());
    }
  });

  test('T2-O8 CA-P08: a auditoria guarda o papel de quem agiu', async () => {
    const m = await montar();
    const suporte = await criarUsuarioDeTeste(m.pool, { papel: 'SUPORTE' });
    const u = await criarUsuarioDeTeste(m.pool);
    valor(await m.bloquear.rodar({ usuarioId: u.id }, ctxDe(suporte)));
    const [evento] = await sql<{ DETALHE: string }>(
      m.pool,
      "SELECT detalhe FROM auditoria WHERE acao = 'USUARIO_BLOQUEADO' AND alvo_id = :id",
      { id: u.id },
    );
    expect(JSON.parse(evento?.DETALHE ?? '{}')).toEqual({ papelDoAtor: 'SUPORTE' });
  });
});

describe('Listagem, auditoria e link (HU-05, RF-USR-05)', () => {
  test('HU-05 #4 / RN-USR-08: o admin só vê dados de conta', async () => {
    const m = await montar();
    const lista = valor(await m.listar.rodar(undefined, m.ctxAdmin));
    expect(lista.length).toBeGreaterThan(0);
    expect(Object.keys(lista[0] ?? {}).sort()).toEqual([
      'assinatura',
      'email',
      'emailVerificado',
      'id',
      'limitesToken',
      'nome',
      'papel',
      'status',
      'ultimoAcessoEm',
    ]);
  });

  test('RN-USR-08: a auditoria do admin só lista ações de conta/segurança (nada financeiro)', async () => {
    const m = await montar();
    // Contagem relativa: o banco pode ter auditoria de outras execuções (POSTGRES_TEST_URL).
    const antes = valor(await m.auditoria.rodar({ pagina: 1, tamanho: 1 }, m.ctxAdmin)).total;
    // Sem data fixa: a linha financeira é a mais recente e cairia no topo se não fosse filtrada.
    const id = await inserir(
      m.pool,
      `INSERT INTO auditoria (ator_id, acao, entidade) VALUES (:ator, 'LANCAMENTO_CRIADO', 'lancamento')`,
      { ator: m.admin.id },
    );
    try {
      const pagina = valor(await m.auditoria.rodar({ pagina: 1, tamanho: 100 }, m.ctxAdmin));
      expect(pagina.itens.some((i) => i.id === id)).toBe(false);
      expect(pagina.itens.some((i) => i.acao === 'LANCAMENTO_CRIADO')).toBe(false);
      expect(pagina.total).toBe(antes);
    } finally {
      await sql(m.pool, 'DELETE FROM auditoria WHERE id = :id', { id });
    }
  });

  test('HU-05 #5: bloqueio audita ator, alvo e IP; a listagem traz o evento primeiro', async () => {
    const m = await montar();
    const u = await criarUsuarioDeTeste(m.pool);
    m.relogio.avancar(1000);
    valor(await m.bloquear.rodar({ usuarioId: u.id }, ctxDe(m.admin, '203.0.113.7')));
    const [linha] = await sql<{ ATOR_ID: number; ALVO_ID: number; IP: string; CRIADO_EM: Date | null }>(
      m.pool,
      "SELECT ator_id, alvo_id, ip, criado_em FROM auditoria WHERE acao = 'USUARIO_BLOQUEADO' AND alvo_id = :id",
      { id: u.id },
    );
    expect(linha).toMatchObject({ ATOR_ID: m.admin.id, ALVO_ID: u.id, IP: '203.0.113.7' });
    expect(linha?.CRIADO_EM).not.toBeNull();

    const pagina = valor(await m.auditoria.rodar({ pagina: 1, tamanho: 1 }, m.ctxAdmin));
    expect(pagina.itens).toHaveLength(1);
    expect(pagina.itens[0]).toMatchObject({
      acao: 'USUARIO_BLOQUEADO',
      ator: { id: m.admin.id },
      alvo: { id: u.id },
      ip: '203.0.113.7',
    });
    expect(pagina.total).toBeGreaterThan(0);
    expect(codigo(await m.auditoria.rodar({ pagina: 0, tamanho: 10 }, m.ctxAdmin))).toBe(
      'PAGINACAO_INVALIDA',
    );
  });

  test('I-2: SMTP que não responde estoura o teto; o link volta com emailEnviado false', async () => {
    const m = await montar();
    const u = await criarUsuarioDeTeste(m.pool);
    const deps = montarDepsDeTeste(m.pool, m.relogio, { mail: new MailTravado(), tetoEnvioEmailMs: 50 });
    const inicio = performance.now();
    const r = valor(
      await casoDeUso(GerarLinkRedefinicao, m.pool, deps).rodar({ usuarioId: u.id }, m.ctxAdmin),
    );
    expect(r.emailEnviado).toBe(false);
    expect(linkDe(r).startsWith('http://app.teste/redefinir-senha/')).toBe(true);
    expect(performance.now() - inicio).toBeLessThan(10_000);
  });

  test('RF-USR-05: link do admin vale 1 h, é aceito pela redefinição e o e-mail sai após o commit', async () => {
    const m = await montar();
    const u = await criarUsuarioDeTeste(m.pool);
    const r = valor(await m.link.rodar({ usuarioId: u.id }, m.ctxAdmin));
    expect(linkDe(r).startsWith('http://app.teste/redefinir-senha/')).toBe(true);
    expect(r.expiraEm.toISOString()).toBe('2026-12-07T13:00:00.000Z');
    expect(r.emailEnviado).toBe(true);
    expect(m.mail.enviados.at(-1)).toMatchObject({ para: u.email });

    const nova = 'nova-senha-valida-1';
    valor(
      await m.redefinir.rodar({ token: linkDe(r).split('/').at(-1) ?? '', novaSenha: nova }, ctxAnonimo()),
    );
    expect(desfecho(await login(m, { email: u.email, senha: nova })).tipo).toBe('SUCESSO');
  });

  test('link novo invalida o anterior; sem e-mail disponível o link ainda volta', async () => {
    const m = await montar();
    const u = await criarUsuarioDeTeste(m.pool);
    const a = valor(await m.link.rodar({ usuarioId: u.id }, m.ctxAdmin));
    m.mail.disponivel = false;
    const antes = m.mail.enviados.length;
    const b = valor(await m.link.rodar({ usuarioId: u.id }, m.ctxAdmin));
    expect(b.emailEnviado).toBe(false);
    expect(m.mail.enviados).toHaveLength(antes);
    const velho = await m.redefinir.rodar(
      { token: linkDe(a).split('/').at(-1) ?? '', novaSenha: 'nova-senha-valida-1' },
      ctxAnonimo(),
    );
    expect(codigo(velho)).toBe('LINK_INVALIDO');
  });

  test('link para usuário bloqueado é recusado com CONTA_SUSPENSA e não cria token', async () => {
    const m = await montar();
    const u = await criarUsuarioDeTeste(m.pool, { status: 'BLOQUEADO' });
    const r = await m.link.rodar({ usuarioId: u.id }, m.ctxAdmin);
    expect(codigo(r)).toBe('CONTA_SUSPENSA');
    const [n] = await sql<{ N: number }>(
      m.pool,
      'SELECT COUNT(*) AS n FROM reset_senha_token WHERE usuario_id = :id',
      {
        id: u.id,
      },
    );
    expect(n?.N).toBe(0);
    expect(m.mail.enviados.filter((e) => e.para === u.email)).toHaveLength(0);
  });

  test('USER recebe ACESSO_NEGADO em todos os casos de uso de administração', async () => {
    const m = await montar();
    const user = await criarUsuarioDeTeste(m.pool);
    const ctx = ctxDe(user);
    const alvo = { usuarioId: m.admin.id };
    const rs = [
      await m.listar.rodar(undefined, ctx),
      await m.bloquear.rodar(alvo, ctx),
      await m.desbloquear.rodar(alvo, ctx),
      await m.papel.rodar({ ...alvo, papel: 'USER' }, ctx),
      await m.link.rodar(alvo, ctx),
      await m.auditoria.rodar({ pagina: 1, tamanho: 10 }, ctx),
    ];
    expect(rs.map(codigo)).toEqual(Array(6).fill('ACESSO_NEGADO'));
  });
});

describe('CriarPrimeiroAdmin (bootstrap)', () => {
  test('sem admin cria ADMIN ativo com evento; repetir recusa; --forcar cria', async () => {
    const m = await montar();
    await sql(m.pool, "UPDATE usuario SET papel = 'USER' WHERE papel = 'ADMIN'");
    const email = `boot-${crypto.randomUUID().slice(0, 8)}@exemplo.com`;
    const entrada = {
      email: `  ${email.toUpperCase()} `,
      nome: ' Dona ',
      senha: 'senha-valida-123',
      forcar: false,
    };

    const { usuarioId } = valor(await m.primeiroAdmin.rodar(entrada, ctxAnonimo()));
    const [u] = await sql<{ PAPEL: string; STATUS: string; NOME: string; EMAIL: string }>(
      m.pool,
      'SELECT papel, status, nome, email FROM usuario WHERE id = :id',
      { id: usuarioId },
    );
    expect(u).toEqual({ PAPEL: 'ADMIN', STATUS: 'ATIVO', NOME: 'Dona', EMAIL: email });
    const [evento] = await sql<{ ATOR_ID: number | null; ALVO_ID: number; DETALHE: string }>(
      m.pool,
      "SELECT ator_id, alvo_id, detalhe FROM auditoria WHERE acao = 'ADMIN_BOOTSTRAP' AND alvo_id = :id",
      { id: usuarioId },
    );
    expect(evento?.ATOR_ID).toBeNull();
    expect(JSON.parse(evento?.DETALHE ?? '{}')).toEqual({ forcar: false });

    const outro = { ...entrada, email: `b-${email}` };
    for (const nome of ['   ', 'x'.repeat(121)]) {
      expect(codigo(await m.primeiroAdmin.rodar({ ...outro, forcar: true, nome }, ctxAnonimo()))).toBe(
        'NOME_INVALIDO',
      );
    }
    expect(codigo(await m.primeiroAdmin.rodar(outro, ctxAnonimo()))).toBe('ADMIN_JA_EXISTE');
    expect(
      codigo(await m.primeiroAdmin.rodar({ ...outro, forcar: true, senha: 'curta' }, ctxAnonimo())),
    ).toBe('SENHA_FRACA');
    expect(
      valor(await m.primeiroAdmin.rodar({ ...outro, forcar: true }, ctxAnonimo())).usuarioId,
    ).toBeGreaterThan(0);
    expect(codigo(await m.primeiroAdmin.rodar({ ...outro, forcar: true }, ctxAnonimo()))).toBe(
      'EMAIL_JA_CADASTRADO',
    );
  });
});

describe('Limites do token de API por usuário (RN-USR-13)', () => {
  test('CA-L7: o admin ajusta, o efetivo reflete o ajuste e a ação é auditada', async () => {
    const m = await montar();
    const alvo = await criarUsuarioDeTeste(m.pool);
    const r = valor(await m.limites.rodar({ usuarioId: alvo.id, porMinuto: 40, porDia: null }, m.ctxAdmin));
    expect(r).toEqual({ efetivo: { porMinuto: 40, porDia: 300 }, ajuste: { porMinuto: 40, porDia: null } });
    const [linha] = await sql<{ LIMITE_TOKEN_MINUTO: number; LIMITE_TOKEN_DIA: number | null }>(
      m.pool,
      'SELECT limite_token_minuto, limite_token_dia FROM usuario WHERE id = :id',
      { id: alvo.id },
    );
    expect(linha).toEqual({ LIMITE_TOKEN_MINUTO: 40, LIMITE_TOKEN_DIA: null });
    const [evento] = await sql<{ DETALHE: string; ATOR_ID: number }>(
      m.pool,
      "SELECT detalhe, ator_id FROM auditoria WHERE acao = 'USUARIO_LIMITES_TOKEN_ALTERADOS' AND alvo_id = :id",
      { id: alvo.id },
    );
    expect(evento?.ATOR_ID).toBe(m.admin.id);
    expect(JSON.parse(evento?.DETALHE ?? '{}')).toEqual({
      de: { porMinuto: null, porDia: null },
      para: { porMinuto: 40, porDia: null },
      papelDoAtor: 'ADMIN',
    });
  });

  test('CA-L8: null nos dois campos volta ao padrão do papel (admin → 100/1000)', async () => {
    const m = await montar();
    const outro = await criarUsuarioDeTeste(m.pool, { papel: 'ADMIN' });
    valor(await m.limites.rodar({ usuarioId: outro.id, porMinuto: 7, porDia: 9 }, m.ctxAdmin));
    const r = valor(
      await m.limites.rodar({ usuarioId: outro.id, porMinuto: null, porDia: null }, m.ctxAdmin),
    );
    expect(r.efetivo).toEqual({ porMinuto: 100, porDia: 1000 });
  });

  test('CA-L9: usuário comum não ajusta limites (ACESSO_NEGADO) e usuário inexistente é 404', async () => {
    const m = await montar();
    const comum = await criarUsuarioDeTeste(m.pool);
    expect(
      codigo(await m.limites.rodar({ usuarioId: comum.id, porMinuto: 1, porDia: 1 }, ctxDe(comum))),
    ).toBe('ACESSO_NEGADO');
    expect(codigo(await m.limites.rodar({ usuarioId: -1, porMinuto: 1, porDia: 1 }, m.ctxAdmin))).toBe(
      'RECURSO_NAO_ENCONTRADO',
    );
  });
});

describe('Listagem mostra os limites do token de API (RN-USR-13)', () => {
  test('CA-L10: cada usuário vem com o limite efetivo e o ajuste gravado', async () => {
    const m = await montar();
    const comum = await criarUsuarioDeTeste(m.pool);
    valor(await m.limites.rodar({ usuarioId: comum.id, porMinuto: 40, porDia: null }, m.ctxAdmin));
    const lista = valor(await m.listar.rodar(undefined, m.ctxAdmin));
    const doComum = lista.find((u) => u.id === comum.id);
    const doAdmin = lista.find((u) => u.id === m.admin.id);
    expect(doComum?.limitesToken).toEqual({
      efetivo: { porMinuto: 40, porDia: 300 },
      ajuste: { porMinuto: 40, porDia: null },
    });
    expect(doAdmin?.limitesToken).toEqual({
      efetivo: { porMinuto: 100, porDia: 1000 },
      ajuste: { porMinuto: null, porDia: null },
    });
  });
});
