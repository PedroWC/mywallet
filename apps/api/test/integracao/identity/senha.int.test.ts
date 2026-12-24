import { describe, expect, test } from 'bun:test';
import type { MailSender } from '../../../src/application/mail';
import { ConsultarRedefinicao } from '../../../src/modules/identity/application/consultar-redefinicao';
import type { DepsIdentity } from '../../../src/modules/identity/application/deps';
import { Entrar } from '../../../src/modules/identity/application/entrar';
import { RedefinirSenha } from '../../../src/modules/identity/application/redefinir-senha';
import { RenovarSessao } from '../../../src/modules/identity/application/renovar-sessao';
import type { Desfecho, SessaoEmitida } from '../../../src/modules/identity/application/sessao';
import { SolicitarRedefinicao } from '../../../src/modules/identity/application/solicitar-redefinicao';
import { TrocarSenha } from '../../../src/modules/identity/application/trocar-senha';
import type { Result } from '../../../src/shared-kernel';
import {
  casoDeUso,
  ctxAnonimo,
  ctxDe,
  linkDoUltimoEmail,
  MailFalso,
  montarDepsDeTeste,
} from '../../support/identity';
import { consultar, obterBancoDeTeste } from '../../support/postgres';
import { relogioAjustavel } from '../../support/relogio';
import { criarUsuarioDeTeste } from '../../support/usuarios';

const HORA = 3_600_000;
const NOVA_SENHA = 'nova-senha-segura-456';

function sessaoDe(r: Result<Desfecho<SessaoEmitida>>): SessaoEmitida {
  if (!r.ok) throw new Error(`falha inesperada: ${r.erro.code}`);
  if (r.valor.tipo !== 'SUCESSO') throw new Error(`recusado: ${r.valor.erro.code}`);
  return r.valor.valor;
}

function codigo(r: Result<unknown> | Result<Desfecho<unknown>>): string | null {
  if (!r.ok) return r.erro.code;
  const v = r.valor as Desfecho<unknown> | undefined;
  return v && typeof v === 'object' && 'tipo' in v && v.tipo === 'RECUSADO' ? v.erro.code : null;
}

async function montar(opcoes: { mail?: MailSender; log?: DepsIdentity<unknown>['log'] } = {}) {
  const { pool } = await obterBancoDeTeste();
  const relogio = relogioAjustavel('2026-12-07T12:00:00Z');
  const mail = new MailFalso();
  const deps = montarDepsDeTeste(pool, relogio, { ...opcoes, mail: opcoes.mail ?? mail });
  const entrar = casoDeUso(Entrar, pool, deps);
  const renovar = casoDeUso(RenovarSessao, pool, deps);
  const login = (email: string, senha: string) =>
    entrar.rodar({ email, senha, userAgent: null }, ctxAnonimo());
  const renovacao = (refreshToken: string) => renovar.rodar({ refreshToken, userAgent: null }, ctxAnonimo());
  return {
    pool,
    relogio,
    mail,
    login,
    renovacao,
    solicitar: casoDeUso(SolicitarRedefinicao, pool, deps),
    consultarLink: casoDeUso(ConsultarRedefinicao, pool, deps),
    redefinir: casoDeUso(RedefinirSenha, pool, deps),
    trocar: casoDeUso(TrocarSenha, pool, deps),
  };
}

const tokenDoLink = (link: string) => link.split('/').at(-1) ?? '';

describe('Recuperação de senha (HU-02)', () => {
  test('HU-02 #1: do 4º pedido na mesma hora em diante não há e-mail, e o último link continua valendo', async () => {
    const { pool, mail, relogio, solicitar, consultarLink } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    for (let i = 0; i < 5; i++) {
      expect(
        (await solicitar.rodar({ email: i % 2 ? u.email.toUpperCase() : u.email }, ctxAnonimo())).ok,
      ).toBe(true);
    }
    expect(mail.enviados).toHaveLength(3);
    const token = tokenDoLink(linkDoUltimoEmail(mail));
    expect((await consultarLink.rodar({ token }, ctxAnonimo())).ok).toBe(true);
    relogio.avancar(HORA + 1);
    await solicitar.rodar({ email: u.email }, ctxAnonimo());
    expect(mail.enviados).toHaveLength(4);
  });

  test('HU-02 #1: e-mail cadastrado recebe link de 1 h; desconhecido não recebe nada', async () => {
    const { pool, mail, solicitar } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const r = await solicitar.rodar({ email: ` ${u.email.toUpperCase()}` }, ctxAnonimo());
    expect(r).toEqual({ ok: true, valor: { usuarioId: u.id } });
    expect(mail.enviados).toHaveLength(1);
    expect(mail.enviados[0]?.para).toBe(u.email);
    expect(mail.enviados[0]?.assunto).toBe('Redefinição de senha do Extrato');
    expect(linkDoUltimoEmail(mail)).toMatch(/^http:\/\/app\.teste\/redefinir-senha\/[A-Za-z0-9_-]{43}$/);
    const [linha] = await consultar<{ E: Date }>(
      pool,
      'SELECT expira_em AS e FROM reset_senha_token WHERE usuario_id = :id',
      { id: u.id },
    );
    expect(linha?.E.toISOString()).toBe('2026-12-07T13:00:00.000Z');
    const eventos = await consultar<{ A: string }>(
      pool,
      'SELECT acao AS a FROM auditoria WHERE alvo_id = :id',
      { id: u.id },
    );
    expect(eventos.map((e) => e.A)).toEqual(['AUTH_REDEFINICAO_SOLICITADA']);

    const desconhecido = await solicitar.rodar(
      { email: `ninguem-${crypto.randomUUID()}@teste.dev` },
      ctxAnonimo(),
    );
    expect(desconhecido).toEqual({ ok: true, valor: { usuarioId: null } });
    expect(mail.enviados).toHaveLength(1);
  });

  test('HU-02 #1: nova solicitação invalida o link anterior', async () => {
    const { pool, mail, solicitar, consultarLink } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    await solicitar.rodar({ email: u.email }, ctxAnonimo());
    const primeiro = tokenDoLink(linkDoUltimoEmail(mail));
    await solicitar.rodar({ email: u.email }, ctxAnonimo());
    const segundo = tokenDoLink(linkDoUltimoEmail(mail));
    expect(codigo(await consultarLink.rodar({ token: primeiro }, ctxAnonimo()))).toBe('LINK_INVALIDO');
    expect((await consultarLink.rodar({ token: segundo }, ctxAnonimo())).ok).toBe(true);
  });

  test('HU-02 #1: o e-mail sai só depois do commit, com o token já visível', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    let pendentesNoEnvio: Promise<number> | undefined;
    const espiao: MailSender = {
      disponivel: true,
      enviar: async () => {
        pendentesNoEnvio = consultar<{ N: number }>(
          pool,
          'SELECT COUNT(*) AS n FROM reset_senha_token WHERE usuario_id = :id AND usado_em IS NULL',
          { id: u.id },
        ).then((l) => l[0]?.N ?? 0);
        // Aguarda a consulta: se o envio ocorresse dentro da transação, ela veria 0.
        await pendentesNoEnvio;
      },
    };
    const { solicitar } = await montar({ mail: espiao });
    expect((await solicitar.rodar({ email: u.email }, ctxAnonimo())).ok).toBe(true);
    expect(await pendentesNoEnvio).toBe(1);
  });

  test('HU-02 #1: falha no envio não desfaz o token e é registrada sem token nem e-mail', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    let avisado: (v: [string, Record<string, unknown> | undefined]) => void = () => {};
    const aviso = new Promise<[string, Record<string, unknown> | undefined]>((r) => {
      avisado = r;
    });
    const quebrado: MailSender = {
      disponivel: true,
      enviar: async (m) => {
        throw Object.assign(new Error(`SMTP recusou ${m.para}: ${m.texto}`), { code: 'EAUTH' });
      },
    };
    const comFalha = await montar({
      mail: quebrado,
      log: { aviso: (mensagem, extra) => avisado([mensagem, extra]) },
    });
    const r = await comFalha.solicitar.rodar({ email: u.email }, ctxAnonimo());
    expect(r.ok).toBe(true);
    const [mensagem, extra] = await aviso;
    expect(extra).toEqual({ usuarioId: u.id, erro: 'Error', codigo: 'EAUTH' });
    const registrado = JSON.stringify([mensagem, extra]);
    expect(registrado).not.toContain(u.email);
    expect(registrado).not.toContain('redefinir-senha');
    const [pendentes] = await consultar<{ N: number }>(
      pool,
      'SELECT COUNT(*) AS n FROM reset_senha_token WHERE usuario_id = :id AND usado_em IS NULL',
      { id: u.id },
    );
    expect(pendentes?.N).toBe(1);
  });

  test('HU-02 #1: a resposta não espera o envio do e-mail', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    const travado: MailSender = { disponivel: true, enviar: () => new Promise<void>(() => {}) };
    const { solicitar } = await montar({ mail: travado });
    expect(await solicitar.rodar({ email: u.email }, ctxAnonimo())).toEqual({
      ok: true,
      valor: { usuarioId: u.id },
    });
  });

  test('HU-02 #1: usuário BLOQUEADO não recebe link', async () => {
    const { pool, mail, solicitar } = await montar();
    const u = await criarUsuarioDeTeste(pool, { status: 'BLOQUEADO' });
    expect((await solicitar.rodar({ email: u.email }, ctxAnonimo())).ok).toBe(true);
    expect(mail.enviados).toHaveLength(0);
  });

  test('HU-02 #2: redefinir revoga as sessões, a nova senha entra e o link não serve de novo', async () => {
    const { pool, mail, login, renovacao, solicitar, redefinir } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const sessao = sessaoDe(await login(u.email, u.senha));
    await solicitar.rodar({ email: u.email }, ctxAnonimo());
    const token = tokenDoLink(linkDoUltimoEmail(mail));

    const r = await redefinir.rodar({ token, novaSenha: NOVA_SENHA }, ctxAnonimo());
    expect(r.ok).toBe(true);
    expect(codigo(await renovacao(sessao.refreshToken))).toBe('SESSAO_INVALIDA');
    sessaoDe(await login(u.email, NOVA_SENHA));
    expect(codigo(await login(u.email, u.senha))).toBe('CREDENCIAIS_INVALIDAS');
    expect(codigo(await redefinir.rodar({ token, novaSenha: NOVA_SENHA }, ctxAnonimo()))).toBe(
      'LINK_INVALIDO',
    );

    const eventos = await consultar<{ A: string; ATOR: number | null }>(
      pool,
      "SELECT acao AS a, ator_id AS ator FROM auditoria WHERE alvo_id = :id AND acao = 'AUTH_SENHA_REDEFINIDA'",
      { id: u.id },
    );
    expect(eventos).toEqual([{ A: 'AUTH_SENHA_REDEFINIDA', ATOR: null }]);
  });

  test('HU-02 #2: senha fraca na redefinição não consome o link', async () => {
    const { pool, mail, solicitar, redefinir, consultarLink } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    await solicitar.rodar({ email: u.email }, ctxAnonimo());
    const token = tokenDoLink(linkDoUltimoEmail(mail));
    expect(codigo(await redefinir.rodar({ token, novaSenha: '123456789' }, ctxAnonimo()))).toBe(
      'SENHA_FRACA',
    );
    expect((await consultarLink.rodar({ token }, ctxAnonimo())).ok).toBe(true);
  });

  test('HU-02 #3: link expirado (1 h) ou usado é LINK_INVALIDO', async () => {
    const { pool, mail, relogio, solicitar, consultarLink, redefinir } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    await solicitar.rodar({ email: u.email }, ctxAnonimo());
    const token = tokenDoLink(linkDoUltimoEmail(mail));
    expect((await consultarLink.rodar({ token }, ctxAnonimo())).ok).toBe(true);
    relogio.avancar(HORA);
    expect(codigo(await consultarLink.rodar({ token }, ctxAnonimo()))).toBe('LINK_INVALIDO');
    expect(codigo(await redefinir.rodar({ token, novaSenha: NOVA_SENHA }, ctxAnonimo()))).toBe(
      'LINK_INVALIDO',
    );

    relogio.definir('2026-12-07T12:00:00Z');
    await solicitar.rodar({ email: u.email }, ctxAnonimo());
    const novo = tokenDoLink(linkDoUltimoEmail(mail));
    expect((await redefinir.rodar({ token: novo, novaSenha: NOVA_SENHA }, ctxAnonimo())).ok).toBe(true);
    expect(codigo(await consultarLink.rodar({ token: novo }, ctxAnonimo()))).toBe('LINK_INVALIDO');
    expect(codigo(await consultarLink.rodar({ token: 'inexistente' }, ctxAnonimo()))).toBe('LINK_INVALIDO');
  });
});

describe('Troca de senha (HU-02 #4)', () => {
  test('HU-02 #4: mantém a sessão atual e encerra as outras', async () => {
    const { pool, login, renovacao, trocar } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const s1 = sessaoDe(await login(u.email, u.senha));
    const s2 = sessaoDe(await login(u.email, u.senha));
    const r = await trocar.rodar(
      { senhaAtual: u.senha, novaSenha: NOVA_SENHA, refreshToken: s1.refreshToken },
      ctxDe(u),
    );
    expect(r.ok).toBe(true);
    sessaoDe(await renovacao(s1.refreshToken));
    expect(codigo(await renovacao(s2.refreshToken))).toBe('SESSAO_INVALIDA');
    sessaoDe(await login(u.email, NOVA_SENHA));
    const eventos = await consultar<{ ATOR: number }>(
      pool,
      "SELECT ator_id AS ator FROM auditoria WHERE acao = 'AUTH_SENHA_TROCADA' AND ator_id = :id",
      { id: u.id },
    );
    expect(eventos).toHaveLength(1);
  });

  test('HU-02 #4: senha atual errada, senha fraca e anônimo', async () => {
    const { pool, trocar } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const errada = await trocar.rodar(
      { senhaAtual: 'nao-e-a-senha', novaSenha: NOVA_SENHA, refreshToken: null },
      ctxDe(u),
    );
    expect(codigo(errada)).toBe('SENHA_ATUAL_INCORRETA');
    const fraca = await trocar.rodar(
      { senhaAtual: u.senha, novaSenha: '123456789', refreshToken: null },
      ctxDe(u),
    );
    expect(codigo(fraca)).toBe('SENHA_FRACA');
    const anonimo = await trocar.rodar(
      { senhaAtual: u.senha, novaSenha: NOVA_SENHA, refreshToken: null },
      ctxAnonimo(),
    );
    expect(codigo(anonimo)).toBe('NAO_AUTENTICADO');
  });

  test('HU-02 #4: refresh de outro usuário não preserva sessão alheia', async () => {
    const { pool, login, renovacao, trocar } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const outro = await criarUsuarioDeTeste(pool);
    const sOutro = sessaoDe(await login(outro.email, outro.senha));
    const sU = sessaoDe(await login(u.email, u.senha));
    await trocar.rodar(
      { senhaAtual: u.senha, novaSenha: NOVA_SENHA, refreshToken: sOutro.refreshToken },
      ctxDe(u),
    );
    expect(codigo(await renovacao(sU.refreshToken))).toBe('SESSAO_INVALIDA');
    sessaoDe(await renovacao(sOutro.refreshToken));
  });

  test('RN-USR-10: falhas de senha atual contam como no login; 5 bloqueiam por 15 min (423)', async () => {
    const { pool, relogio, login, trocar } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const tentar = (senhaAtual: string) =>
      trocar.rodar({ senhaAtual, novaSenha: NOVA_SENHA, refreshToken: null }, ctxDe(u));
    const falhas = async () =>
      (
        await consultar<{ F: number; B: Date | null }>(
          pool,
          'SELECT falhas_login AS f, bloqueado_ate AS b FROM usuario WHERE id = :id',
          { id: u.id },
        )
      )[0];

    expect(codigo(await tentar('errada-1'))).toBe('SENHA_ATUAL_INCORRETA');
    // O contador é gravado mesmo na recusa (commit do desfecho RECUSADO).
    expect((await falhas())?.F).toBe(1);
    for (let i = 2; i <= 5; i++) expect(codigo(await tentar(`errada-${i}`))).toBe('SENHA_ATUAL_INCORRETA');
    expect((await falhas())?.B).toEqual(new Date('2026-12-07T12:15:00Z'));

    // Bloqueado: até a senha certa é recusada, com segundosRestantes; o login também.
    const bloqueada = await tentar(u.senha);
    if (!bloqueada.ok || bloqueada.valor.tipo !== 'RECUSADO') throw new Error('esperava RECUSADO');
    expect(bloqueada.valor.erro.code).toBe('LOGIN_BLOQUEADO_TEMPORARIAMENTE');
    expect(bloqueada.valor.erro.tipo).toBe('BLOQUEADO');
    expect(bloqueada.valor.erro.detalhes?.segundosRestantes).toBe(900);
    expect(codigo(await login(u.email, u.senha))).toBe('LOGIN_BLOQUEADO_TEMPORARIAMENTE');

    const bloqueios = await consultar<{ N: number }>(
      pool,
      "SELECT COUNT(*) AS n FROM auditoria WHERE acao = 'AUTH_LOGIN_BLOQUEIO_TEMPORARIO' AND alvo_id = :id",
      { id: u.id },
    );
    expect(bloqueios[0]?.N).toBe(1);

    relogio.avancar(15 * 60_000);
    const ok = await tentar(u.senha);
    expect(ok).toEqual({ ok: true, valor: { tipo: 'SUCESSO', valor: undefined } });
    expect((await falhas())?.F).toBe(0);
  });

  test('RN-USR-14: falhas no login não travam a conta; só as da troca de senha (sessão autenticada) contam em falhas_login', async () => {
    const { pool, login, trocar } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    for (let i = 0; i < 3; i++) await login(u.email, 'errada-no-login');
    for (let i = 0; i < 2; i++) {
      await trocar.rodar({ senhaAtual: 'errada', novaSenha: NOVA_SENHA, refreshToken: null }, ctxDe(u));
    }
    const [conta] = await consultar<{ F: number }>(
      pool,
      'SELECT falhas_login AS f FROM usuario WHERE id = :id',
      {
        id: u.id,
      },
    );
    expect(conta?.F).toBe(2);
    sessaoDe(await login(u.email, u.senha));
  });
});
