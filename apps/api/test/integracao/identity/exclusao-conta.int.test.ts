import { describe, expect, test } from 'bun:test';
import type { ConviteCriadoDto, EventoAuditoriaDto, PaginaDto } from '@extrato/shared';
import type { DadosDoUsuarioDoModulo } from '../../../src/application/dados-do-usuario';
import { dadosDoUsuarioDosModulos } from '../../../src/composicao';
import type { AppHono } from '../../../src/infra/http/app';
import type { Conexao } from '../../../src/infra/postgres/conexao';
import type { Pool } from '../../../src/infra/postgres/pool';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { ConviteRepositorioPostgres } from '../../../src/modules/identity/infra/convite-repositorio-postgres';
import { ResetSenhaRepositorioPostgres } from '../../../src/modules/identity/infra/reset-senha-repositorio-postgres';
import { OnboardingPostgres } from '../../../src/modules/registry/infra/onboarding-postgres';
import { ok } from '../../../src/shared-kernel';
import { pedirComo, type UsuarioComToken, usuariosComOnboarding } from '../../support/isolamento';
import { consultar, obterBancoDeTeste } from '../../support/postgres';
import { importarPlanilha, povoar } from '../../support/povoamento';
import { linhasDoUsuario } from '../../support/residuos';
import {
  criarAppDeTeste,
  criarUsuarioDeTeste,
  emitirAccessToken,
  errosDoApp,
  marcaDeErros,
  SENHA_PADRAO_TESTE,
  type UsuarioDeTeste,
} from '../../support/usuarios';

const DIA_MS = 86_400_000;
let ipSeq = 0;
/** IP novo por requisição pública: o limite de login por IP não interfere nos testes. */
const ipNovo = () => `203.0.113.${(ipSeq++ % 250) + 1}`;

/** `POST /auth/conta/excluir`; um 500 inesperado mostra os erros do app desde a requisição. */
async function excluir(
  app: AppHono,
  token: string,
  senha: string,
  opcoes: { cookie?: string; esperar500?: boolean } = {},
): Promise<Response> {
  const antes = marcaDeErros();
  const res = await app.request('/api/v1/auth/conta/excluir', {
    method: 'POST',
    headers: {
      'X-Real-IP': '198.51.100.81',
      Authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      ...(opcoes.cookie ? { Cookie: opcoes.cookie } : {}),
    },
    body: JSON.stringify({ senha }),
  });
  if (res.status === 500 && !opcoes.esperar500) {
    throw new Error(`500 em POST /auth/conta/excluir: ${errosDoApp(antes)}`);
  }
  return res;
}

/** Login real: devolve a resposta e o cookie de refresh (`nome=valor`). */
async function entrar(app: AppHono, email: string, senha = SENHA_PADRAO_TESTE) {
  const res = await app.request('/api/v1/auth/login', {
    method: 'POST',
    headers: { 'X-Real-IP': ipNovo(), 'content-type': 'application/json' },
    body: JSON.stringify({ email, senha }),
  });
  const cookie = (res.headers.get('set-cookie') ?? '').split(';')[0] ?? '';
  return { res, cookie };
}

async function naTransacao(pool: Pool, fn: (cx: Conexao) => Promise<void>): Promise<void> {
  const r = await new UnitOfWorkPostgres(pool).executar(async (cx) => {
    await fn(cx);
    return ok(undefined);
  });
  if (!r.ok) throw r.erro;
}

const hashFalso = () => (crypto.randomUUID() + crypto.randomUUID()).replaceAll('-', '').slice(0, 64);

async function existeUsuario(pool: Pool, id: number): Promise<boolean> {
  return (await consultar(pool, 'SELECT id FROM usuario WHERE id = :id', { id })).length > 0;
}

async function codigo(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

async function montar(opcoes: Parameters<typeof criarAppDeTeste>[0] = {}) {
  const { pool } = await obterBancoDeTeste();
  const app = await criarAppDeTeste(opcoes);
  return { app, pool, ...(await usuariosComOnboarding(app, pool)) };
}

type Extras = { conviteAceito: number; conviteCriado: number | null; cookie: string };

/**
 * Povoa todas as tabelas de A (como na exportação, Task 7) e ainda: chave de idempotência,
 * sessão ativa, link de redefinição pendente, convite aceito por A e, se `admin`, convite criado
 * por A para outro e-mail.
 */
async function povoarTudo(
  app: AppHono,
  pool: Pool,
  a: UsuarioComToken,
  criadorDoConvite: number,
  admin: boolean,
): Promise<Extras> {
  await povoar(app, a);
  await importarPlanilha(app, a);
  const comChave = await pedirComo(
    app,
    a.token,
    {
      metodo: 'POST',
      caminho: '/lancamentos',
      corpo: {
        valor: 100,
        estabelecimento: 'Idempotente',
        data: '2026-12-06',
        competencia: '2026-12',
        meioPagamentoId: a.meio,
        responsavelId: a.titular,
        categoriaId: a.categoria,
      },
    },
    { 'Idempotency-Key': `exclusao-${crypto.randomUUID()}` },
  );
  expect(comChave.status).toBe(201);
  // T2-O4: o desfecho de envio de e-mail guarda só o id (sem endereço); na exclusão a linha fica anônima.
  await pool.query(
    `INSERT INTO envio_email (usuario_id, tipo, status, tentativas) VALUES ($1, 'REDEFINICAO', 'ENVIADO', 1)`,
    [a.usuario.id],
  );
  // T2-O6: aceite dos termos (some com a conta) e autoria da configuração do cadastro (fica nula).
  await pool.query(
    `INSERT INTO aceite_termos (usuario_id, tipo, versao) VALUES ($1, 'TERMOS', '1'), ($1, 'PRIVACIDADE', '1')`,
    [a.usuario.id],
  );
  // C-01 CA-10: a cópia temporária de um lançamento excluído some com a conta.
  await pool.query(
    `INSERT INTO lancamento_excluido (usuario_id, lancamento_id, dados, excluido_em) VALUES ($1, 1, '{}', now())`,
    [a.usuario.id],
  );
  if (admin) await pool.query('UPDATE configuracao_cadastro SET atualizado_por = $1', [a.usuario.id]);
  // T2-O7: a cobrança e a assinatura do gateway ficam sem vínculo; o aviso e o uso do cupom somem.
  await pool.query(
    `INSERT INTO assinatura_gateway (referencia, usuario_id, plano_id, preapproval_id, valor, status)
     SELECT gen_random_uuid(), $1, id, $2, 19.90, 'AUTORIZADA' FROM plano WHERE codigo = 'PESSOAL'`,
    [a.usuario.id, `pre-${a.usuario.id}`],
  );
  await pool.query(
    `INSERT INTO cobranca (referencia, usuario_id, registrado_por, plano_id, valor, meio, status, pago_em, observacao)
     SELECT gen_random_uuid(), $1, $2, id, 19.90, 'MANUAL', 'PAGA', now(), $3 FROM plano WHERE codigo = 'PESSOAL'`,
    [a.usuario.id, admin ? a.usuario.id : null, `obs-${a.usuario.id}`],
  );
  await pool.query(
    `INSERT INTO aviso_cobranca (usuario_id, tipo, referente_a) VALUES ($1, 'TESTE_ACABANDO', '2026-12-01')`,
    [a.usuario.id],
  );
  await pool.query(
    `INSERT INTO lembrete_enviado (usuario_id, tipo, referencia_id, referente_a, criado_em) VALUES ($1, 'FATURA', 1, '2026-12-10', now())`,
    [a.usuario.id],
  );
  await pool.query(
    `WITH c AS (INSERT INTO cupom (codigo, dias) VALUES ($2, 5) RETURNING id)
     INSERT INTO cupom_uso (usuario_id, cupom_id) SELECT $1, id FROM c`,
    [a.usuario.id, `EXCLUSAO-${a.usuario.id}`],
  );
  if (admin) await pool.query('UPDATE configuracao_cobranca SET atualizado_por = $1', [a.usuario.id]);
  // CA-17: o token de API do usuário também some com a conta.
  const comToken = await pedirComo(app, a.token, {
    metodo: 'POST',
    caminho: '/tokens-api',
    corpo: { nome: 'Agente', validadeDias: 30, escopos: ['lancamentos:criar'] },
  });
  expect(comToken.status).toBe(201);
  const { res, cookie } = await entrar(app, a.usuario.email);
  expect(res.status).toBe(200);

  let conviteAceito = 0;
  let conviteCriado: number | null = null;
  await naTransacao(pool, async (cx) => {
    await new ResetSenhaRepositorioPostgres(cx).criar({
      usuarioId: a.usuario.id,
      tokenHash: hashFalso(),
      expiraEm: new Date(Date.now() + DIA_MS),
    });
    const convites = new ConviteRepositorioPostgres(cx);
    const aceito = await convites.criar({
      email: a.usuario.email,
      papel: a.usuario.papel,
      tokenHash: hashFalso(),
      expiraEm: new Date(Date.now() + DIA_MS),
      criadoPor: criadorDoConvite,
    });
    await convites.marcarUsado(aceito.id, a.usuario.id, new Date());
    conviteAceito = aceito.id;
    if (admin) {
      const outro = await convites.criar({
        email: `convidado-${crypto.randomUUID().slice(0, 8)}@teste.dev`,
        papel: 'USER',
        tokenHash: hashFalso(),
        expiraEm: new Date(Date.now() + DIA_MS),
        criadoPor: a.usuario.id,
      });
      conviteCriado = outro.id;
    }
  });
  return { conviteAceito, conviteCriado, cookie };
}

/** Torna A administrador (com token novo, papel ADMIN). */
async function promover(pool: Pool, a: UsuarioComToken): Promise<UsuarioComToken> {
  await consultar(pool, "UPDATE usuario SET papel = 'ADMIN' WHERE id = :id", { id: a.usuario.id });
  const usuario: UsuarioDeTeste = { ...a.usuario, papel: 'ADMIN' };
  return { ...a, usuario, token: await emitirAccessToken(usuario) };
}

async function adminComOnboarding(pool: Pool): Promise<UsuarioDeTeste & { token: string }> {
  const u = await criarUsuarioDeTeste(pool, { papel: 'ADMIN', nome: 'Admin Exclusão' });
  await naTransacao(pool, async (cx) => void (await new OnboardingPostgres().garantir(cx, u.id, u.nome)));
  return { ...u, token: await emitirAccessToken(u) };
}

/** Colunas que só um administrador preenche. */
const SO_DE_ADMIN = [
  'CONVITE.CRIADO_POR',
  'CONFIGURACAO_CADASTRO.ATUALIZADO_POR',
  'CONFIGURACAO_COBRANCA.ATUALIZADO_POR',
  'COBRANCA.REGISTRADO_POR',
];

const naoZeradas = (linhas: Record<string, number>) => Object.entries(linhas).filter(([, n]) => n !== 0);

describe('exclusão da própria conta (HU-27 #2, RF-CFG-03)', () => {
  for (const papel of ['USER', 'ADMIN'] as const) {
    test(`C-01 CA-10, T2-O7 CA-H05, HU-27 #2 (${papel}): remove tudo de A, sem resíduo em nenhuma tabela, e B fica intocado`, async () => {
      const m = await montar();
      const a = papel === 'ADMIN' ? await promover(m.pool, m.a) : m.a;
      const extras = await povoarTudo(m.app, m.pool, a, m.adminC.usuario.id, papel === 'ADMIN');
      await povoar(m.app, m.b);
      const deB = await linhasDoUsuario(m.pool, m.b.usuario.id);

      const antes = await linhasDoUsuario(m.pool, a.usuario.id);
      // Toda coluna que aponta para usuário precisa estar povoada: tabela nova sem povoamento falha aqui.
      const vazias = Object.entries(antes)
        .filter(([chave, n]) => n === 0 && !(papel === 'USER' && SO_DE_ADMIN.includes(chave)))
        .map(([chave]) => chave);
      expect(vazias, 'povoe estas colunas no teste').toEqual([]);

      const res = await excluir(m.app, a.token, SENHA_PADRAO_TESTE, { cookie: extras.cookie });
      expect(res.status).toBe(204);
      const setCookie = res.headers.get('set-cookie') ?? '';
      expect(setCookie).toContain('extrato_refresh=;');
      expect(setCookie).toContain('Max-Age=0');
      expect(setCookie).toContain('Path=/api/v1/auth');

      expect(naoZeradas(await linhasDoUsuario(m.pool, a.usuario.id))).toEqual([]);
      expect(await existeUsuario(m.pool, a.usuario.id)).toBe(false);
      // T2-O7 CA-H05: a cobrança fica sem vínculo nem observação, e o cancelamento entra na fila do gateway.
      const alvo = `pre-${a.usuario.id}`;
      expect(
        await consultar(m.pool, 'SELECT status FROM assinatura_gateway WHERE preapproval_id = :alvo', {
          alvo,
        }),
      ).toEqual([{ STATUS: 'CANCELADA' }]);
      expect(
        await consultar(m.pool, 'SELECT tipo, concluida_em FROM tarefa_gateway WHERE alvo = :alvo', { alvo }),
      ).toEqual([{ TIPO: 'CANCELAR_ASSINATURA', CONCLUIDA_EM: null }]);
      expect(
        await consultar(m.pool, 'SELECT id FROM cobranca WHERE observacao = :o', {
          o: `obs-${a.usuario.id}`,
        }),
      ).toEqual([]);
      expect(
        await consultar(m.pool, 'SELECT id FROM convite WHERE id = :id', { id: extras.conviteAceito }),
      ).toEqual([]);
      if (extras.conviteCriado !== null) {
        const [convite] = await consultar<{ CRIADO_POR: number | null }>(
          m.pool,
          'SELECT criado_por FROM convite WHERE id = :id',
          { id: extras.conviteCriado },
        );
        expect(convite).toEqual({ CRIADO_POR: null });
      }
      expect(await linhasDoUsuario(m.pool, m.b.usuario.id)).toEqual(deB);
    });
  }

  test('Review Focus 3: depois de excluir, o access token antigo e o refresh antigo respondem 401', async () => {
    const m = await montar();
    const { res: login, cookie } = await entrar(m.app, m.a.usuario.email);
    expect(login.status).toBe(200);
    expect((await excluir(m.app, m.a.token, SENHA_PADRAO_TESTE, { cookie })).status).toBe(204);

    const eu = await pedirComo(m.app, m.a.token, { metodo: 'GET', caminho: '/eu' });
    expect(eu.status).toBe(401);
    const refresh = await m.app.request('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'X-Real-IP': ipNovo(), Cookie: cookie },
    });
    expect(refresh.status).toBe(401);
  });

  test('Review Focus 3 / RN-USR-10: senha errada → 400 SENHA_INCORRETA sem remover nada; a 6ª tentativa é 423', async () => {
    const m = await montar();
    await povoar(m.app, m.a);
    const antes = await linhasDoUsuario(m.pool, m.a.usuario.id);

    const primeira = await excluir(m.app, m.a.token, 'senha-errada-000');
    expect(primeira.status).toBe(400);
    const corpo = await codigo(primeira);
    expect(corpo.code).toBe('SENHA_INCORRETA');
    expect(corpo.erros).toEqual([{ campo: 'senha', mensagem: 'Senha incorreta.' }]);
    expect(await linhasDoUsuario(m.pool, m.a.usuario.id)).toEqual(antes);
    expect(await existeUsuario(m.pool, m.a.usuario.id)).toBe(true);

    for (let i = 2; i <= 5; i++) {
      const res = await excluir(m.app, m.a.token, 'senha-errada-000');
      expect(res.status, `tentativa ${i}`).toBe(400);
    }
    const sexta = await excluir(m.app, m.a.token, SENHA_PADRAO_TESTE);
    expect(sexta.status).toBe(423);
    expect(typeof (await codigo(sexta)).segundosRestantes).toBe('number');
    expect((await entrar(m.app, m.a.usuario.email)).res.status).toBe(423);
    expect(await linhasDoUsuario(m.pool, m.a.usuario.id)).toEqual(antes);
  });

  test('Review Focus 2 / RN-USR-07: o único ADMIN ativo não exclui a própria conta (422 ULTIMO_ADMIN)', async () => {
    const { pool } = await obterBancoDeTeste();
    const app = await criarAppDeTeste();
    await consultar(pool, "UPDATE usuario SET status = 'BLOQUEADO' WHERE papel = 'ADMIN'");
    const admin = await adminComOnboarding(pool);
    const antes = await linhasDoUsuario(pool, admin.id);

    const res = await excluir(app, admin.token, SENHA_PADRAO_TESTE);
    expect(res.status).toBe(422);
    expect((await codigo(res)).code).toBe('ULTIMO_ADMIN');
    expect(await existeUsuario(pool, admin.id)).toBe(true);
    expect(await linhasDoUsuario(pool, admin.id)).toEqual(antes);
  });

  test('Review Focus 2: dois admins se excluindo em paralelo → um 204, outro 422 ULTIMO_ADMIN; resta um ADMIN', async () => {
    const { pool } = await obterBancoDeTeste();
    const app = await criarAppDeTeste();
    await consultar(pool, "UPDATE usuario SET status = 'BLOQUEADO' WHERE papel = 'ADMIN'");
    const x = await adminComOnboarding(pool);
    const y = await adminComOnboarding(pool);

    const respostas = await Promise.all([
      excluir(app, x.token, SENHA_PADRAO_TESTE),
      excluir(app, y.token, SENHA_PADRAO_TESTE),
    ]);
    expect(respostas.map((r) => r.status).sort()).toEqual([204, 422]);
    const recusada = respostas.find((r) => r.status === 422) as Response;
    expect((await codigo(recusada)).code).toBe('ULTIMO_ADMIN');
    const [ativos] = await consultar<{ N: number }>(
      pool,
      "SELECT COUNT(*) AS n FROM usuario WHERE papel = 'ADMIN' AND status = 'ATIVO'",
    );
    expect(ativos?.N).toBe(1);
  });

  test('RNF-20: um removedor que falha depois do ledger desfaz tudo (500) e não grava a auditoria', async () => {
    const reais = dadosDoUsuarioDosModulos();
    const falho: DadosDoUsuarioDoModulo<Conexao> = {
      exportar: async () => ({}),
      remover: async () => {
        throw new Error('falha simulada na remoção');
      },
    };
    // Ordem real: statement, settlement, ledger, importing, budget, registry → falha após o ledger.
    const portas = [...reais.slice(0, 3), falho, ...reais.slice(3)];
    const m = await montar({ dadosDoUsuario: portas });
    await povoar(m.app, m.a);
    await importarPlanilha(m.app, m.a);
    const antes = await linhasDoUsuario(m.pool, m.a.usuario.id);

    const res = await excluir(m.app, m.a.token, SENHA_PADRAO_TESTE, { esperar500: true });
    expect(res.status).toBe(500);
    expect(await linhasDoUsuario(m.pool, m.a.usuario.id)).toEqual(antes);
    expect(await existeUsuario(m.pool, m.a.usuario.id)).toBe(true);
    const auditoria = await consultar(
      m.pool,
      "SELECT id FROM auditoria WHERE acao = 'CONTA_EXCLUIDA' AND ator_id = :id",
      { id: m.a.usuario.id },
    );
    expect(auditoria).toEqual([]);
  });

  test('auditoria: CONTA_EXCLUIDA aparece ao admin só com ids no banco, alvo sem nome e sem e-mail', async () => {
    const m = await montar();
    expect((await excluir(m.app, m.a.token, SENHA_PADRAO_TESTE)).status).toBe(204);

    const [linha] = await consultar<{ ID: number; ATOR_ID: number; ALVO_ID: number; DETALHE: string | null }>(
      m.pool,
      "SELECT id, ator_id, alvo_id, detalhe FROM auditoria WHERE acao = 'CONTA_EXCLUIDA' AND ator_id = :id",
      { id: m.a.usuario.id },
    );
    expect(linha).toMatchObject({ ATOR_ID: m.a.usuario.id, ALVO_ID: m.a.usuario.id, DETALHE: null });

    const res = await pedirComo(m.app, m.adminC.token, {
      metodo: 'GET',
      caminho: '/admin/auditoria?pagina=1&tamanho=100',
    });
    expect(res.status).toBe(200);
    const { itens } = (await res.json()) as PaginaDto<EventoAuditoriaDto>;
    const evento = itens.find((e) => e.id === String(linha?.ID));
    expect(evento).toBeDefined();
    expect(evento?.acao).toBe('CONTA_EXCLUIDA');
    expect(evento?.alvo).toEqual({ id: String(m.a.usuario.id), nome: '' });
    expect(evento?.detalhe).toBeNull();
    expect(JSON.stringify(evento)).not.toContain(m.a.usuario.email);
  });

  test('RF-CFG-03: o e-mail de A some do detalhe dos eventos de convite e o ip dos eventos de A é anulado', async () => {
    const m = await montar();
    const email = `convidada-${crypto.randomUUID().slice(0, 8)}@teste.dev`;
    const criadoRes = await pedirComo(m.app, m.adminC.token, {
      metodo: 'POST',
      caminho: '/admin/convites',
      corpo: { email },
    });
    expect(criadoRes.status).toBe(201);
    const conviteId = ((await criadoRes.json()) as ConviteCriadoDto).convite.id;
    const reemitido = await pedirComo(m.app, m.adminC.token, {
      metodo: 'POST',
      caminho: `/admin/convites/${conviteId}/reemitir`,
      corpo: { validadeDias: 7 },
    });
    expect(reemitido.status).toBe(201);
    const u = await criarUsuarioDeTeste(m.pool, { email, nome: 'Convidada Excluída' });
    const token = await emitirAccessToken(u);
    expect((await entrar(m.app, email)).res.status).toBe(200);
    expect((await excluir(m.app, token, 'senha-errada-000')).status).toBe(400);

    const comEmail = `SELECT COUNT(*) AS n FROM auditoria WHERE strpos(detalhe::text, :email) > 0`;
    const comIp = `SELECT COUNT(*) AS n FROM auditoria
                   WHERE (ator_id = :id OR (ator_id IS NULL AND alvo_id = :id)) AND ip IS NOT NULL`;
    const [antesEmail] = await consultar<{ N: number }>(m.pool, comEmail, { email });
    const [antesIp] = await consultar<{ N: number }>(m.pool, comIp, { id: u.id });
    expect(antesEmail?.N).toBe(2);
    expect(antesIp?.N).toBeGreaterThan(0);

    expect((await excluir(m.app, token, SENHA_PADRAO_TESTE)).status).toBe(204);
    const [depoisEmail] = await consultar<{ N: number }>(m.pool, comEmail, { email });
    const [depoisIp] = await consultar<{ N: number }>(m.pool, comIp, { id: u.id });
    expect(depoisEmail?.N).toBe(0);
    expect(depoisIp?.N).toBe(0);
    // Os eventos continuam lá, só com ids.
    const convites = await consultar<{ ACAO: string; DETALHE: string | null }>(
      m.pool,
      "SELECT acao, detalhe FROM auditoria WHERE acao IN ('CONVITE_CRIADO', 'CONVITE_REEMITIDO') AND entidade_id = :id",
      { id: Number(conviteId) },
    );
    expect(convites.map((c) => c.DETALHE)).toEqual([null, null]);
    const [doUsuario] = await consultar<{ N: number }>(
      m.pool,
      'SELECT COUNT(*) AS n FROM auditoria WHERE ator_id = :id OR alvo_id = :id',
      { id: u.id },
    );
    expect(doUsuario?.N).toBeGreaterThan(0);
  });

  test('RN-USR-10: senha errada na exclusão grava AUTH_LOGIN_FALHA com motivo e origem, sem e-mail', async () => {
    const m = await montar();
    expect((await excluir(m.app, m.a.token, 'senha-errada-000')).status).toBe(400);
    const linhas = await consultar<{ ATOR_ID: number | null; DETALHE: string }>(
      m.pool,
      "SELECT ator_id, detalhe::text AS detalhe FROM auditoria WHERE acao = 'AUTH_LOGIN_FALHA' AND alvo_id = :id",
      { id: m.a.usuario.id },
    );
    expect(linhas).toHaveLength(1);
    expect(linhas[0]?.ATOR_ID).toBeNull();
    expect(JSON.parse(linhas[0]?.DETALHE ?? '{}')).toEqual({
      motivo: 'SENHA_INCORRETA',
      origem: 'EXCLUSAO_DE_CONTA',
    });
  });

  test('sem token: 401; rota sem id na URL', async () => {
    const m = await montar();
    const res = await m.app.request('/api/v1/auth/conta/excluir', {
      method: 'POST',
      headers: { 'X-Real-IP': '198.51.100.82', 'content-type': 'application/json' },
      body: JSON.stringify({ senha: SENHA_PADRAO_TESTE }),
    });
    expect(res.status).toBe(401);
    const comId = await pedirComo(m.app, m.b.token, {
      metodo: 'POST',
      caminho: `/auth/conta/excluir/${m.a.usuario.id}`,
      corpo: { senha: SENHA_PADRAO_TESTE },
    });
    expect(comId.status).toBe(404);
    expect(await existeUsuario(m.pool, m.a.usuario.id)).toBe(true);
  });

  test('senha vazia: 400 ENTRADA_INVALIDA com "Informe a senha."', async () => {
    const m = await montar();
    const res = await excluir(m.app, m.a.token, '');
    expect(res.status).toBe(400);
    const corpo = await codigo(res);
    expect(corpo.erros).toEqual([{ campo: 'senha', mensagem: 'Informe a senha.' }]);
  });
});
