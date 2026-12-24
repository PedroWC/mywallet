import { describe, expect, test } from 'bun:test';
import type { MailSender } from '../../../src/application/mail';
import { cobrancaDasContas, dadosDoUsuarioDosModulos } from '../../../src/composicao';
import { carregarAmbiente } from '../../../src/config/ambiente';
import { ContadorDeTaxaEmMemoria } from '../../../src/infra/contador-de-taxa-memoria';
import { criarApp } from '../../../src/infra/http/app';
import { criarLogger } from '../../../src/infra/logger';
import { MailSenderNulo } from '../../../src/infra/mail/mail-nulo';
import type { Pool } from '../../../src/infra/postgres/pool';
import { JANELA_REUSO_REFRESH_MS } from '../../../src/modules/identity/application/sessao';
import { criarModuloIdentity } from '../../../src/modules/identity/composicao';
import { OnboardingPostgres } from '../../../src/modules/registry/infra/onboarding-postgres';
import { aguardarAte } from '../../support/esperar';
import { guardaDeTeste } from '../../support/guarda';
import { MailFalso, SEGREDO_JWT_TESTE } from '../../support/identity';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';
import { relogioAjustavel } from '../../support/relogio';
import { criarUsuarioDeTeste, type UsuarioDeTeste } from '../../support/usuarios';

const ambiente = carregarAmbiente({
  DATABASE_URL: 'postgres://u:s@localhost/nao-usado',
  JWT_SECRET: SEGREDO_JWT_TESTE,
  APP_URL: 'http://app.teste',
});

let ultimoIp = 0;

type Opcoes = { corpo?: unknown; token?: string; cookie?: string | null; ip?: string };

async function montar(opcoes: { mail?: MailSender; ambiente?: typeof ambiente } = {}) {
  const { pool } = await obterBancoDeTeste();
  const relogio = relogioAjustavel('2026-12-07T12:00:00Z');
  const linhas: string[] = [];
  const logger = criarLogger('info', { write: (s: string) => void linhas.push(s) });
  const mail = opcoes.mail ?? new MailFalso();
  const identity = criarModuloIdentity({
    pool,
    ambiente: opcoes.ambiente ?? ambiente,
    relogio,
    mail,
    guarda: guardaDeTeste,
    contador: new ContadorDeTaxaEmMemoria(),
    onboarding: new OnboardingPostgres(),
    dadosDoUsuario: dadosDoUsuarioDosModulos(),
    cobranca: cobrancaDasContas(),
    logger,
  });
  const app = criarApp({ logger, prontidao: async () => true, relogio, montarRotasV1: identity.montarRotas });
  ultimoIp += 1;
  const ipPadrao = `198.51.100.${ultimoIp}`;

  const pedir = (metodo: string, caminho: string, o: Opcoes = {}) => {
    const headers: Record<string, string> = { 'X-Real-IP': o.ip ?? ipPadrao };
    if (o.corpo !== undefined) headers['content-type'] = 'application/json';
    if (o.token) headers.Authorization = `Bearer ${o.token}`;
    if (o.cookie) headers.Cookie = `extrato_refresh=${o.cookie}`;
    return app.request(`/api/v1${caminho}`, {
      method: metodo,
      headers,
      ...(o.corpo === undefined ? {} : { body: JSON.stringify(o.corpo) }),
    });
  };

  const entrar = async (u: Pick<UsuarioDeTeste, 'email' | 'senha'>) => {
    const res = await pedir('POST', '/auth/login', { corpo: { email: u.email, senha: u.senha } });
    expect(res.status).toBe(200);
    return { token: (await res.json()).accessToken as string, cookie: cookieDe(res) };
  };

  return { pool, relogio, mail, linhas, pedir, entrar };
}

function cookieDe(res: Response): string | null {
  return res.headers.get('set-cookie')?.match(/extrato_refresh=([^;]*)/)?.[1] || null;
}

async function bloquearOutrosAdmins(pool: Pool): Promise<void> {
  await executar(pool, "UPDATE usuario SET status = 'BLOQUEADO' WHERE papel = 'ADMIN'");
}

describe('HTTP de sessão', () => {
  test('RNF-02: login devolve o access token no corpo e o refresh só em cookie seguro', async () => {
    const { pedir } = await montar();
    const u = await criarUsuarioDeTeste((await obterBancoDeTeste()).pool);
    const res = await pedir('POST', '/auth/login', { corpo: { email: u.email, senha: u.senha } });
    expect(res.status).toBe(200);
    const texto = await res.text();
    const corpo = JSON.parse(texto);
    expect(typeof corpo.accessToken).toBe('string');
    expect(corpo.expiraEm).toBe('2026-12-07T12:15:00.000Z');
    expect(corpo.usuario.papel).toBe('USER');
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('extrato_refresh=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Path=/api/v1/auth');
    expect(setCookie).toContain('Max-Age=2592000');
    const refresh = cookieDe(res);
    expect(refresh).toHaveLength(43);
    expect(texto).not.toContain(refresh ?? '-');
  });

  test('HU-01 #2: senha errada e e-mail inexistente dão a mesma resposta', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const errada = await pedir('POST', '/auth/login', {
      corpo: { email: u.email, senha: 'outra-senha-123' },
    });
    const inexistente = await pedir('POST', '/auth/login', {
      corpo: { email: 'ninguem-aqui@teste.dev', senha: 'outra-senha-123' },
    });
    for (const res of [errada, inexistente]) {
      expect(res.status).toBe(401);
      expect(res.headers.get('content-type')).toStartWith('application/problem+json');
    }
    const a = await errada.json();
    const b = await inexistente.json();
    expect(a.code).toBe('CREDENCIAIS_INVALIDAS');
    expect(b.code).toBe(a.code);
    expect(a.detail).toBe('E-mail ou senha inválidos.');
    expect(b.detail).toBe(a.detail);
  });

  test('HU-01 #3 / RN-USR-14: após 4 senhas erradas do par, a próxima tentativa recebe 423 com segundosRestantes', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    for (let i = 0; i < 4; i++) {
      const r = await pedir('POST', '/auth/login', { corpo: { email: u.email, senha: 'outra-senha-123' } });
      expect(r.status).toBe(401);
    }
    const res = await pedir('POST', '/auth/login', { corpo: { email: u.email, senha: u.senha } });
    expect(res.status).toBe(423);
    const corpo = await res.json();
    expect(corpo.code).toBe('LOGIN_BLOQUEADO_TEMPORARIAMENTE');
    expect(corpo.segundosRestantes).toBe(1);
    expect(corpo.detail).toBe('Muitas tentativas. Tente de novo em 00:01.');
  });

  test('RNF-04: 11º login do mesmo IP → 429 com Retry-After', async () => {
    const { pedir } = await montar();
    for (let i = 0; i < 10; i++) {
      // Um e-mail por tentativa: o atraso por par (RN-USR-14) não deve mascarar o limite por IP.
      const r = await pedir('POST', '/auth/login', {
        corpo: { email: `x${i}@teste.dev`, senha: 'qualquer-coisa' },
      });
      expect(r.status).toBe(401);
    }
    const res = await pedir('POST', '/auth/login', {
      corpo: { email: 'x@teste.dev', senha: 'qualquer-coisa' },
    });
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe('MUITAS_REQUISICOES');
    expect(Number(res.headers.get('retry-after'))).toBeGreaterThan(0);
    const outroIp = await pedir('POST', '/auth/login', {
      corpo: { email: 'x@teste.dev', senha: 'qualquer-coisa' },
      ip: '192.0.2.250',
    });
    expect(outroIp.status).toBe(401);
  });

  test('IPv6 CA-01, CA-02: o /64 divide o limite de login; o /64 vizinho não', async () => {
    const { pedir } = await montar();
    const tentar = (i: number, ip: string) =>
      pedir('POST', '/auth/login', { corpo: { email: `v6-${i}@teste.dev`, senha: 'qualquer-coisa' }, ip });
    for (let i = 0; i < 10; i++) expect((await tentar(i, `2001:db8:1:2::${i + 1}`)).status).toBe(401);
    expect((await tentar(10, '2001:db8:1:2:abcd::1')).status).toBe(429);
    expect((await tentar(11, '2001:db8:1:3::1')).status).toBe(401);
  });

  test('IPv6 CA-05: sessão e auditoria guardam o endereço completo', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const ip = '2001:db8:1:9::7';
    const res = await pedir('POST', '/auth/login', { corpo: { email: u.email, senha: u.senha }, ip });
    expect(res.status).toBe(200);
    const gravados = await consultar<{ IP: string }>(
      pool,
      `SELECT ip FROM refresh_token WHERE usuario_id = :id
        UNION ALL SELECT ip FROM auditoria WHERE :id IN (ator_id, alvo_id) AND acao LIKE 'AUTH_LOGIN%'`,
      { id: u.id },
    );
    expect(gravados.map((g) => g.IP)).toEqual([ip, ip]);
  });

  test('RNF-04: LIMITE_LOGIN_TESTE é ignorada fora de NODE_ENV=test (11º login → 429)', async () => {
    const { pedir, linhas } = await montar({
      ambiente: { ...ambiente, NODE_ENV: 'production', LIMITE_LOGIN_TESTE: 1000 },
    });
    const corpo = { email: 'x@teste.dev', senha: 'qualquer-coisa' };
    for (let i = 0; i < 10; i++) {
      const r = await pedir('POST', '/auth/login', { corpo: { ...corpo, email: `x${i}@teste.dev` } });
      expect(r.status).toBe(401);
    }
    expect((await pedir('POST', '/auth/login', { corpo })).status).toBe(429);
    expect(linhas.some((l) => l.includes('LIMITE_LOGIN_TESTE ignorada fora de NODE_ENV=test'))).toBe(true);
  });

  test('RNF-04: com NODE_ENV=test, LIMITE_LOGIN_TESTE amplia o limite (11º login não é 429)', async () => {
    const { pedir } = await montar({ ambiente: { ...ambiente, NODE_ENV: 'test', LIMITE_LOGIN_TESTE: 1000 } });
    const corpo = { email: 'x@teste.dev', senha: 'qualquer-coisa' };
    for (let i = 0; i < 10; i++) {
      const r = await pedir('POST', '/auth/login', { corpo: { ...corpo, email: `x${i}@teste.dev` } });
      expect(r.status).toBe(401);
    }
    expect((await pedir('POST', '/auth/login', { corpo })).status).toBe(401);
  });

  test('RNF-04: 101ª requisição autenticada do mesmo usuário em 1 min → 429', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir, entrar } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const { token } = await entrar(u);
    for (let i = 0; i < 100; i++) expect((await pedir('GET', '/eu', { token })).status).toBe(200);
    const res = await pedir('GET', '/eu', { token });
    expect(res.status).toBe(429);
    expect((await res.json()).code).toBe('MUITAS_REQUISICOES');
  });

  test('HU-01 #5 / RN-USR-11: refresh rotaciona; reuso do antigo derruba a família', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir, entrar, relogio } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const { cookie: antigo } = await entrar(u);
    const renovado = await pedir('POST', '/auth/refresh', { cookie: antigo });
    expect(renovado.status).toBe(200);
    expect(typeof (await renovado.json()).accessToken).toBe('string');
    const novo = cookieDe(renovado);
    expect(novo).toHaveLength(43);
    expect(novo).not.toBe(antigo);

    // CA-04: reapresentar logo em seguida (resposta perdida) é tolerado.
    expect((await pedir('POST', '/auth/refresh', { cookie: antigo })).status).toBe(200);

    // CA-05: depois da janela é reuso e derruba a família.
    relogio.avancar(JANELA_REUSO_REFRESH_MS + 1_000);
    const reuso = await pedir('POST', '/auth/refresh', { cookie: antigo });
    expect(reuso.status).toBe(401);
    expect((await reuso.json()).code).toBe('SESSAO_INVALIDA');
    expect(reuso.headers.get('set-cookie')).toContain('Max-Age=0');

    const depois = await pedir('POST', '/auth/refresh', { cookie: novo });
    expect(depois.status).toBe(401);
  });

  test('refresh sem cookie → 401 SESSAO_INVALIDA', async () => {
    const { pedir } = await montar();
    const res = await pedir('POST', '/auth/refresh');
    expect(res.status).toBe(401);
    expect(res.headers.get('content-type')).toStartWith('application/problem+json');
    expect((await res.json()).code).toBe('SESSAO_INVALIDA');
  });

  test('logout → 204 com cookie limpo; refresh depois → 401', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir, entrar } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const { cookie } = await entrar(u);
    const res = await pedir('POST', '/auth/logout', { cookie });
    expect(res.status).toBe(204);
    const limpo = res.headers.get('set-cookie') ?? '';
    expect(limpo).toContain('extrato_refresh=;');
    expect(limpo).toContain('Max-Age=0');
    expect(limpo).toContain('Path=/api/v1/auth');
    expect((await pedir('POST', '/auth/refresh', { cookie })).status).toBe(401);
  });

  test('login de conta BLOQUEADA com senha correta → 403 CONTA_SUSPENSA', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir } = await montar();
    const u = await criarUsuarioDeTeste(pool, { status: 'BLOQUEADO' });
    const res = await pedir('POST', '/auth/login', { corpo: { email: u.email, senha: u.senha } });
    expect(res.status).toBe(403);
    const corpo = await res.json();
    expect(corpo.code).toBe('CONTA_SUSPENSA');
    expect(corpo.detail).toBe('Acesso suspenso. Fale com o administrador.');
  });

  test('GET /admin/usuarios sem token → 401 NAO_AUTENTICADO', async () => {
    const { pedir } = await montar();
    const res = await pedir('GET', '/admin/usuarios');
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('NAO_AUTENTICADO');
  });

  test('logout sem cookie → 204 e cookie limpo', async () => {
    const { pedir } = await montar();
    const res = await pedir('POST', '/auth/logout');
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  test('I-1: refresh tem limite próprio (300/IP) e logout nenhum; não consomem a cota pública', async () => {
    const { pedir } = await montar();
    for (let i = 0; i < 300; i++) expect((await pedir('POST', '/auth/refresh')).status).toBe(401);
    for (let i = 0; i < 40; i++) expect((await pedir('POST', '/auth/logout')).status).toBe(204);
    expect((await pedir('POST', '/auth/refresh')).status).toBe(429);
    expect((await pedir('POST', '/auth/logout')).status).toBe(204);
    expect((await pedir('POST', '/auth/senha/esqueci', { corpo: {} })).status).toBe(400);
  });

  test('requisição sem X-Real-IP cai no balde sem-ip e avisa uma única vez, sem dados sensíveis', async () => {
    const { pedir, linhas } = await montar();
    for (let i = 0; i < 3; i++) await pedir('POST', '/auth/refresh', { ip: '' });
    const avisos = linhas.filter((l) => l.includes('requisicao sem X-Real-IP'));
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain('"level":40');
    expect(avisos[0]).not.toContain('extrato_refresh');
  });

  test('Review Focus 2: usuário bloqueado perde o acesso na hora, mesmo com access token válido', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir, entrar } = await montar();
    const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
    const u = await criarUsuarioDeTeste(pool);
    const { token } = await entrar(u);
    expect((await pedir('GET', '/eu', { token })).status).toBe(200);
    const { token: tokenAdmin } = await entrar(admin);
    const bloqueio = await pedir('POST', `/admin/usuarios/${u.id}/bloquear`, { token: tokenAdmin });
    expect(bloqueio.status).toBe(200);
    expect((await bloqueio.json()).status).toBe('BLOQUEADO');
    const res = await pedir('GET', '/eu', { token });
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('SESSAO_INVALIDA');
  });

  test('token expirado → SESSAO_INVALIDA; sem cabeçalho → NAO_AUTENTICADO; USER no admin → 403', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir, entrar, relogio } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const { token } = await entrar(u);
    const eu = await pedir('GET', '/eu', { token });
    expect(await eu.json()).toEqual({
      id: String(u.id),
      nome: u.nome,
      email: u.email,
      papel: 'USER',
      aceiteNecessario: false,
    });

    const negado = await pedir('GET', '/admin/usuarios', { token });
    expect(negado.status).toBe(403);
    const corpoNegado = await negado.json();
    expect(corpoNegado.code).toBe('ACESSO_NEGADO');
    expect(corpoNegado.detail).toBe('Acesso negado.');

    const semCabecalho = await pedir('GET', '/eu');
    expect(semCabecalho.status).toBe(401);
    expect((await semCabecalho.json()).code).toBe('NAO_AUTENTICADO');

    relogio.avancar(15 * 60_000 + 1000);
    const expirado = await pedir('GET', '/eu', { token });
    expect(expirado.status).toBe(401);
    expect((await expirado.json()).code).toBe('SESSAO_INVALIDA');
  });

  test('PUT /auth/senha com senha atual errada → 400 SENHA_ATUAL_INCORRETA em senhaAtual', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir, entrar } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const { token } = await entrar(u);
    const res = await pedir('PUT', '/auth/senha', {
      token,
      corpo: { senhaAtual: 'nao-e-a-senha', novaSenha: 'nova-senha-forte-1' },
    });
    expect(res.status).toBe(400);
    const corpo = await res.json();
    expect(corpo.code).toBe('SENHA_ATUAL_INCORRETA');
    expect(corpo.erros[0].campo).toBe('senhaAtual');

    const ok = await pedir('PUT', '/auth/senha', {
      token,
      corpo: { senhaAtual: u.senha, novaSenha: 'nova-senha-forte-1' },
    });
    expect(ok.status).toBe(204);
  });

  test('RN-USR-10: 5 senhas atuais erradas em PUT /auth/senha → 423 com segundosRestantes', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir, entrar } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const { token } = await entrar(u);
    const trocar = (senhaAtual: string) =>
      pedir('PUT', '/auth/senha', { token, corpo: { senhaAtual, novaSenha: 'nova-senha-forte-1' } });
    for (let i = 0; i < 5; i++) expect((await trocar('nao-e-a-senha')).status).toBe(400);
    const res = await trocar(u.senha);
    expect(res.status).toBe(423);
    const corpo = await res.json();
    expect(corpo.code).toBe('LOGIN_BLOQUEADO_TEMPORARIAMENTE');
    expect(corpo.segundosRestantes).toBe(900);
  });
});

describe('HTTP de convites', () => {
  test('HU-04: criar, consultar, aceitar e não reutilizar o convite', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir, entrar } = await montar();
    const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
    const { token } = await entrar(admin);
    const email = `conv-${crypto.randomUUID().slice(0, 8)}@teste.dev`;

    const criado = await pedir('POST', '/admin/convites', { token, corpo: { email } });
    expect(criado.status).toBe(201);
    const dto = await criado.json();
    expect(dto.convite.status).toBe('PENDENTE');
    expect(dto.convite.papel).toBe('USER');
    expect(dto.link).toStartWith('http://app.teste/convite/');
    const conviteToken = dto.link.split('/').at(-1);

    const consulta = await pedir('GET', `/convites/${conviteToken}`);
    expect(consulta.status).toBe(200);
    expect(await consulta.json()).toEqual({ email, papel: 'USER' });

    const aceite = await pedir('POST', `/convites/${conviteToken}/aceitar`, {
      corpo: { nome: 'Convidada', senha: 'senha-do-convite-1' },
    });
    expect(aceite.status).toBe(201);
    expect((await aceite.json()).usuario.email).toBe(email);
    expect(cookieDe(aceite)).toHaveLength(43);

    const deNovo = await pedir('GET', `/convites/${conviteToken}`);
    expect(deNovo.status).toBe(404);
    expect((await deNovo.json()).code).toBe('CONVITE_INVALIDO');

    const malformado = await pedir('GET', '/convites/abc');
    expect(malformado.status).toBe(404);
    expect((await malformado.json()).code).toBe('CONVITE_INVALIDO');
  });

  test('RN-USR-02: validadeDias fora de 1..30 e nome vazio são barrados pelo esquema', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir, entrar } = await montar();
    const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
    const { token } = await entrar(admin);
    for (const validadeDias of [0, 31]) {
      const res = await pedir('POST', '/admin/convites', {
        token,
        corpo: { email: 'val@teste.dev', validadeDias },
      });
      expect(res.status).toBe(400);
      expect((await res.json()).erros[0].campo).toBe('validadeDias');
    }
    const criado = await pedir('POST', '/admin/convites', {
      token,
      corpo: { email: `nome-${crypto.randomUUID().slice(0, 8)}@teste.dev` },
    });
    const conviteToken = (await criado.json()).link.split('/').at(-1);
    const semNome = await pedir('POST', `/convites/${conviteToken}/aceitar`, {
      corpo: { nome: '   ', senha: 'senha-do-convite-1' },
    });
    expect(semNome.status).toBe(400);
    expect((await semNome.json()).erros[0].campo).toBe('nome');
  });
});

describe('HTTP de recuperação de senha', () => {
  test('HU-02 #1: e-mail cadastrado e desconhecido recebem o mesmo 202', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir, mail } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const a = await pedir('POST', '/auth/senha/esqueci', { corpo: { email: u.email } });
    const b = await pedir('POST', '/auth/senha/esqueci', { corpo: { email: 'nao-existe@teste.dev' } });
    expect(a.status).toBe(202);
    expect(b.status).toBe(202);
    const corpoA = await a.text();
    expect(corpoA).toBe(await b.text());
    expect(JSON.parse(corpoA).mensagem).toBe(
      'Se o e-mail estiver cadastrado, você vai receber um link para criar uma nova senha.',
    );
    await aguardarAte(() => (mail as MailFalso).enviados.length === 1);
    expect((mail as MailFalso).enviados.map((m) => m.para)).toEqual([u.email]);
  });

  test('HU-02: sem SMTP responde o mesmo 202 e registra aviso sem o e-mail', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir, linhas } = await montar({ mail: new MailSenderNulo() });
    const u = await criarUsuarioDeTeste(pool);
    const res = await pedir('POST', '/auth/senha/esqueci', { corpo: { email: u.email } });
    expect(res.status).toBe(202);
    const aviso = linhas.find((l) => l.includes('redefinicao de senha solicitada sem SMTP configurado'));
    expect(aviso).toContain('"level":40');
    expect(aviso).toContain('"request_id"');
    expect(linhas.join('')).not.toContain(u.email);
  });

  test('link de redefinição: token malformado → 404 LINK_INVALIDO', async () => {
    const { pedir } = await montar();
    const res = await pedir('GET', '/auth/senha/redefinir/abc');
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('LINK_INVALIDO');
  });
});

describe('HTTP de administração', () => {
  test('HU-05 #4/#5: lista só dados de conta e auditoria mostra o bloqueio com IP', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir, entrar } = await montar();
    const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN', nome: 'Admin Auditor' });
    const alvo = await criarUsuarioDeTeste(pool, { nome: 'Alvo Bloqueado' });
    const { token } = await entrar(admin);

    const lista = await pedir('GET', '/admin/usuarios', { token });
    expect(lista.status).toBe(200);
    const { itens } = await lista.json();
    expect(itens.length).toBeGreaterThan(0);
    for (const item of itens) {
      expect(Object.keys(item).sort()).toEqual([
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
    }

    const bloqueio = await pedir('POST', `/admin/usuarios/${alvo.id}/bloquear`, {
      token,
      ip: '203.0.113.7',
    });
    expect(bloqueio.status).toBe(200);

    const pagina = await pedir('GET', '/admin/auditoria?pagina=1&tamanho=5', { token });
    expect(pagina.status).toBe(200);
    const corpo = await pagina.json();
    expect(corpo.pagina).toBe(1);
    expect(corpo.tamanho).toBe(5);
    expect(corpo.itens[0].acao).toBe('USUARIO_BLOQUEADO');
    expect(corpo.itens[0].ator.nome).toBe('Admin Auditor');
    expect(corpo.itens[0].alvo.nome).toBe('Alvo Bloqueado');
    expect(corpo.itens[0].ip).toBe('203.0.113.7');

    const grande = await pedir('GET', '/admin/auditoria?pagina=1&tamanho=101', { token });
    expect(grande.status).toBe(400);
    expect((await grande.json()).code).toBe('ENTRADA_INVALIDA');

    const idRuim = await pedir('POST', '/admin/usuarios/abc/bloquear', { token });
    expect(idRuim.status).toBe(400);
  });

  test('ULTIMO_ADMIN: o único admin ativo não pode se bloquear', async () => {
    const { pool } = await obterBancoDeTeste();
    await bloquearOutrosAdmins(pool);
    const { pedir, entrar } = await montar();
    const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
    const { token } = await entrar(admin);
    const res = await pedir('POST', `/admin/usuarios/${admin.id}/bloquear`, { token });
    expect(res.status).toBe(422);
    const corpo = await res.json();
    expect(corpo.code).toBe('ULTIMO_ADMIN');
    expect(corpo.detail).toBe('O sistema precisa de ao menos um administrador ativo.');
  });
});

describe('M-07: access token cortado por tokens_validos_apos (T2-O1)', () => {
  const SENHA_NOVA = 'nova-senha-segura-456';

  test('T2-O1 CA-01: logout invalida o access token em circulação; novo login funciona', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir, entrar, relogio } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const antigo = await entrar(u);
    expect((await pedir('GET', '/eu', { token: antigo.token })).status).toBe(200);
    relogio.avancar(2000);
    expect((await pedir('POST', '/auth/logout', { cookie: antigo.cookie })).status).toBe(204);
    expect((await pedir('GET', '/eu', { token: antigo.token })).status).toBe(401);
    relogio.avancar(2000);
    const novo = await entrar(u);
    expect((await pedir('GET', '/eu', { token: novo.token })).status).toBe(200);
  });

  test('T2-O1 CA-02: troca de senha corta o token anterior e a sessão renovada pelo cookie segue', async () => {
    const { pool } = await obterBancoDeTeste();
    const { pedir, entrar, relogio } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const outro = await entrar(u);
    const atual = await entrar(u);
    relogio.avancar(2000);
    const troca = await pedir('PUT', '/auth/senha', {
      token: atual.token,
      cookie: atual.cookie,
      corpo: { senhaAtual: u.senha, novaSenha: SENHA_NOVA },
    });
    expect(troca.status).toBeLessThan(300);
    expect((await pedir('GET', '/eu', { token: outro.token })).status).toBe(401);
    expect((await pedir('GET', '/eu', { token: atual.token })).status).toBe(401);
    // O cliente renova pelo cookie da sessão preservada e continua.
    const renovada = await pedir('POST', '/auth/refresh', { cookie: atual.cookie });
    expect(renovada.status).toBe(200);
    const token = ((await renovada.json()) as { accessToken: string }).accessToken;
    expect((await pedir('GET', '/eu', { token })).status).toBe(200);
  });
});
