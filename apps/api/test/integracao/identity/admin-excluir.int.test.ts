import { describe, expect, test } from 'bun:test';
import type { EventoAuditoriaDto, PaginaDto } from '@extrato/shared';
import type { AppHono } from '../../../src/infra/http/app';
import { pedirComo, usuariosComOnboarding } from '../../support/isolamento';
import { consultar, obterBancoDeTeste } from '../../support/postgres';
import { povoar } from '../../support/povoamento';
import { linhasDoUsuario } from '../../support/residuos';
import {
  criarAppDeTeste,
  criarUsuarioDeTeste,
  emitirAccessToken,
  errosDoApp,
  marcaDeErros,
  ROTAS_ADMIN,
} from '../../support/usuarios';

/** `POST /admin/usuarios/:id/excluir`; um 500 inesperado mostra os erros do app. */
async function excluirComo(app: AppHono, token: string, alvoId: number | string, email: unknown) {
  const antes = marcaDeErros();
  const res = await pedirComo(app, token, {
    metodo: 'POST',
    caminho: `/admin/usuarios/${alvoId}/excluir`,
    corpo: { email },
  });
  if (res.status === 500) throw new Error(`500 em excluir: ${errosDoApp(antes)}`);
  return res;
}

async function problema(res: Response): Promise<Record<string, unknown>> {
  return (await res.json()) as Record<string, unknown>;
}

async function existe(pool: Awaited<ReturnType<typeof obterBancoDeTeste>>['pool'], id: number) {
  return (await consultar(pool, 'SELECT id FROM usuario WHERE id = :id', { id })).length > 0;
}

async function montar() {
  const { pool } = await obterBancoDeTeste();
  const app = await criarAppDeTeste();
  return { app, pool, ...(await usuariosComOnboarding(app, pool)) };
}

/** Só os admins criados pelo teste ficam ativos (a regra do último admin vale para o banco todo). */
async function soEstesAdmins(pool: Awaited<ReturnType<typeof obterBancoDeTeste>>['pool'], ids: number[]) {
  await consultar(pool, "UPDATE usuario SET status = 'BLOQUEADO' WHERE papel = 'ADMIN'");
  for (const id of ids) await consultar(pool, "UPDATE usuario SET status = 'ATIVO' WHERE id = :id", { id });
}

describe('admin exclui usuário (RF-USR-07, HU-05 #3 e #6, UC-04)', () => {
  test('HU-05 #6: e-mail digitado com outra caixa e espaços → 204, sem resíduo, sessões de B → 401', async () => {
    const m = await montar();
    await povoar(m.app, m.b);
    const a = await linhasDoUsuario(m.pool, m.a.usuario.id);
    expect(Object.values(await linhasDoUsuario(m.pool, m.b.usuario.id)).some((n) => n > 0)).toBe(true);

    const digitado = `  ${m.b.usuario.email.toUpperCase()}  `;
    const res = await excluirComo(m.app, m.adminC.token, m.b.usuario.id, digitado);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');

    const resto = Object.entries(await linhasDoUsuario(m.pool, m.b.usuario.id)).filter(([, n]) => n !== 0);
    expect(resto).toEqual([]);
    expect(await existe(m.pool, m.b.usuario.id)).toBe(false);
    expect((await pedirComo(m.app, m.b.token, { metodo: 'GET', caminho: '/eu' })).status).toBe(401);
    expect(await linhasDoUsuario(m.pool, m.a.usuario.id)).toEqual(a);
  });

  test('HU-05 #6: e-mail errado → 400 CONFIRMACAO_INVALIDA ligada ao campo e nada muda', async () => {
    const m = await montar();
    await povoar(m.app, m.b);
    const antes = await linhasDoUsuario(m.pool, m.b.usuario.id);

    const res = await excluirComo(m.app, m.adminC.token, m.b.usuario.id, m.a.usuario.email);
    expect(res.status).toBe(400);
    const corpo = await problema(res);
    expect(corpo.code).toBe('CONFIRMACAO_INVALIDA');
    expect(corpo.erros).toEqual([{ campo: 'email', mensagem: 'O e-mail digitado não confere.' }]);
    expect(await existe(m.pool, m.b.usuario.id)).toBe(true);
    expect(await linhasDoUsuario(m.pool, m.b.usuario.id)).toEqual(antes);
    expect((await pedirComo(m.app, m.b.token, { metodo: 'GET', caminho: '/eu' })).status).toBe(200);
  });

  test('id inexistente → 404 RECURSO_NAO_ENCONTRADO; id malformado → 400 como as rotas vizinhas', async () => {
    const m = await montar();
    const inexistente = await excluirComo(m.app, m.adminC.token, 999_999_999, 'x@x.dev');
    expect(inexistente.status).toBe(404);
    expect((await problema(inexistente)).code).toBe('RECURSO_NAO_ENCONTRADO');
    const malformado = await excluirComo(m.app, m.adminC.token, 'abc', 'x@x.dev');
    expect(malformado.status).toBe(400);
  });

  test('corpo sem e-mail válido → 400 de validação e nada muda', async () => {
    const m = await montar();
    const res = await excluirComo(m.app, m.adminC.token, m.b.usuario.id, 'isso-nao-e-email');
    expect(res.status).toBe(400);
    expect(await existe(m.pool, m.b.usuario.id)).toBe(true);
  });

  test('HU-05 #3: o único ADMIN ativo não se exclui (422 ULTIMO_ADMIN) e nada muda', async () => {
    const m = await montar();
    await soEstesAdmins(m.pool, [m.adminC.usuario.id]);
    const antes = await linhasDoUsuario(m.pool, m.adminC.usuario.id);

    const res = await excluirComo(m.app, m.adminC.token, m.adminC.usuario.id, m.adminC.usuario.email);
    expect(res.status).toBe(422);
    expect((await problema(res)).code).toBe('ULTIMO_ADMIN');
    expect(await existe(m.pool, m.adminC.usuario.id)).toBe(true);
    expect(await linhasDoUsuario(m.pool, m.adminC.usuario.id)).toEqual(antes);
  });

  test('HU-05 #3: com dois admins ativos, um exclui o outro e também pode excluir a si mesmo → 204', async () => {
    const m = await montar();
    const outro = await criarUsuarioDeTeste(m.pool, { papel: 'ADMIN', nome: 'Outro Admin' });
    await soEstesAdmins(m.pool, [m.adminC.usuario.id, outro.id]);

    const r1 = await excluirComo(m.app, m.adminC.token, outro.id, outro.email);
    expect(r1.status).toBe(204);
    expect(await existe(m.pool, outro.id)).toBe(false);

    // Voltou a ser o único: de novo recusado.
    const r2 = await excluirComo(m.app, m.adminC.token, m.adminC.usuario.id, m.adminC.usuario.email);
    expect(r2.status).toBe(422);

    const terceiro = await criarUsuarioDeTeste(m.pool, { papel: 'ADMIN', nome: 'Terceiro Admin' });
    const r3 = await excluirComo(m.app, m.adminC.token, m.adminC.usuario.id, m.adminC.usuario.email);
    expect(r3.status).toBe(204);
    const setCookie = r3.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('extrato_refresh=;');
    expect(setCookie).toContain('Max-Age=0');
    expect(setCookie).toContain('Path=/api/v1/auth');
    expect(r1.headers.get('set-cookie')).toBeNull();
    expect(await existe(m.pool, m.adminC.usuario.id)).toBe(false);
    expect(await existe(m.pool, terceiro.id)).toBe(true);
  });

  test('HU-05 #3: dois admins se excluindo em paralelo → um 204 e um 422; resta um ADMIN ativo', async () => {
    const m = await montar();
    const outro = await criarUsuarioDeTeste(m.pool, { papel: 'ADMIN', nome: 'Paralelo' });
    await soEstesAdmins(m.pool, [m.adminC.usuario.id, outro.id]);
    const tokenOutro = await emitirAccessToken(outro);

    const rs = await Promise.all([
      excluirComo(m.app, m.adminC.token, m.adminC.usuario.id, m.adminC.usuario.email),
      excluirComo(m.app, tokenOutro, outro.id, outro.email),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([204, 422]);
    const [ativos] = await consultar<{ N: number }>(
      m.pool,
      "SELECT COUNT(*) AS n FROM usuario WHERE papel = 'ADMIN' AND status = 'ATIVO'",
    );
    expect(ativos?.N).toBe(1);
  });

  test('RN-USR-08/RN-ISO: USER recebe 403 na rota e nada muda em B', async () => {
    const m = await montar();
    const rota = ROTAS_ADMIN.find((r) => r.caminho(1).endsWith('/excluir'));
    expect(rota).toBeDefined();
    const antes = await linhasDoUsuario(m.pool, m.b.usuario.id);
    const res = await pedirComo(m.app, m.a.token, {
      metodo: 'POST',
      caminho: `/admin/usuarios/${m.b.usuario.id}/excluir`,
      corpo: { email: m.b.usuario.email },
    });
    expect(res.status).toBe(403);
    expect(await existe(m.pool, m.b.usuario.id)).toBe(true);
    expect(await linhasDoUsuario(m.pool, m.b.usuario.id)).toEqual(antes);
  });

  test('auditoria: USUARIO_EXCLUIDO com ator admin, alvo B, só com o papel de quem agiu, sem e-mail; resposta sem dados financeiros', async () => {
    const m = await montar();
    const res = await excluirComo(m.app, m.adminC.token, m.b.usuario.id, m.b.usuario.email);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');

    const [linha] = await consultar<{ ID: number; ATOR_ID: number; ALVO_ID: number; DETALHE: string | null }>(
      m.pool,
      "SELECT id, ator_id, alvo_id, detalhe FROM auditoria WHERE acao = 'USUARIO_EXCLUIDO' AND alvo_id = :id",
      { id: m.b.usuario.id },
    );
    expect(linha).toMatchObject({
      ATOR_ID: m.adminC.usuario.id,
      ALVO_ID: m.b.usuario.id,
    });
    expect(JSON.parse(linha?.DETALHE ?? '{}')).toEqual({ papelDoAtor: 'ADMIN' });

    const lista = await pedirComo(m.app, m.adminC.token, {
      metodo: 'GET',
      caminho: '/admin/auditoria?pagina=1&tamanho=100',
    });
    const { itens } = (await lista.json()) as PaginaDto<EventoAuditoriaDto>;
    const evento = itens.find((e) => e.id === String(linha?.ID));
    expect(evento?.acao).toBe('USUARIO_EXCLUIDO');
    expect(evento?.ator?.id).toBe(String(m.adminC.usuario.id));
    expect(evento?.alvo).toEqual({ id: String(m.b.usuario.id), nome: '' });
    expect(evento?.detalhe).toEqual({ papelDoAtor: 'ADMIN' });
    expect(JSON.stringify(evento)).not.toContain(m.b.usuario.email);
  });

  test('RF-CFG-03: ip anulado só nos eventos de B (ator B, ou sem ator com alvo B); o ip do admin fica', async () => {
    const m = await montar();
    const b = m.b.usuario.id;
    const admin = m.adminC.usuario.id;
    const bloq = await pedirComo(m.app, m.adminC.token, {
      metodo: 'POST',
      caminho: `/admin/usuarios/${b}/bloquear`,
    });
    expect(bloq.status).toBe(200);
    const desb = await pedirComo(m.app, m.adminC.token, {
      metodo: 'POST',
      caminho: `/admin/usuarios/${b}/desbloquear`,
    });
    expect(desb.status).toBe(200);
    await consultar(
      m.pool,
      `INSERT INTO auditoria (ator_id, alvo_id, acao, ip) VALUES (:b, :b, 'TESTE_DO_PROPRIO', '203.0.113.10')`,
      { b },
    );
    await consultar(
      m.pool,
      `INSERT INTO auditoria (ator_id, alvo_id, acao, ip) VALUES (NULL, :b, 'TESTE_SEM_ATOR', '203.0.113.11')`,
      { b },
    );

    expect((await excluirComo(m.app, m.adminC.token, b, m.b.usuario.email)).status).toBe(204);

    const linhas = await consultar<{ ACAO: string; ATOR_ID: number | null; IP: string | null }>(
      m.pool,
      'SELECT acao, ator_id, ip FROM auditoria WHERE alvo_id = :b OR ator_id = :b ORDER BY id',
      { b },
    );
    const doAdmin = linhas.filter((l) => l.ATOR_ID === admin);
    expect(doAdmin.map((l) => l.ACAO)).toEqual([
      'USUARIO_BLOQUEADO',
      'USUARIO_DESBLOQUEADO',
      'USUARIO_EXCLUIDO',
    ]);
    for (const l of doAdmin) expect(l.IP, l.ACAO).toBe('198.51.100.99');
    const deB = linhas.filter((l) => l.ATOR_ID !== admin);
    expect(deB.map((l) => l.ACAO)).toEqual(expect.arrayContaining(['TESTE_DO_PROPRIO', 'TESTE_SEM_ATOR']));
    for (const l of deB) expect(l.IP, l.ACAO).toBeNull();
  });

  test('RF-CFG-03: e-mail em caixa mista no detalhe de convite também é anonimizado', async () => {
    const m = await montar();
    const email = m.b.usuario.email;
    const misto = email.charAt(0).toUpperCase() + email.slice(1, 4).toUpperCase() + email.slice(4);
    expect(misto).not.toBe(email);
    await consultar(
      m.pool,
      `INSERT INTO auditoria (ator_id, acao, entidade, detalhe)
       VALUES (:admin, 'CONVITE_CRIADO', 'CONVITE', :detalhe)`,
      { admin: m.adminC.usuario.id, detalhe: JSON.stringify({ email: misto, papel: 'USER' }) },
    );
    const comEmail = 'SELECT COUNT(*) AS n FROM auditoria WHERE lower(detalhe::text) LIKE :p';
    const p = `%${email}%`;
    expect((await consultar<{ N: number }>(m.pool, comEmail, { p }))[0]?.N).toBeGreaterThan(0);

    expect((await excluirComo(m.app, m.adminC.token, m.b.usuario.id, email)).status).toBe(204);
    expect((await consultar<{ N: number }>(m.pool, comEmail, { p }))[0]?.N).toBe(0);
  });
});
