import { describe, expect, test } from 'bun:test';
import type { TokenApiCriadoDto } from '@extrato/shared';
import type { AppComRotas } from '../../../src/infra/http/openapi/gerar';
import { acessoDe } from '../../../src/infra/http/validacao';
import { criarLogger } from '../../../src/infra/logger';
import { corpoDoProblema, pedirComo } from '../../support/isolamento';
import { montarLedger } from '../../support/ledger-http';
import { consultar } from '../../support/postgres';

type Montagem = Awaited<ReturnType<typeof montarLedger>>;
type Usuario = Awaited<ReturnType<Montagem['novoUsuario']>>;

const lancamento = (u: Usuario, extra: Record<string, unknown> = {}) => ({
  valor: 4500,
  estabelecimento: 'Mercado do Zé',
  data: '2026-12-07',
  meioPagamentoId: u.contaPropria,
  responsavelId: u.titular,
  ...extra,
});

/** Cria um token de API pela rota de gestão (sessão JWT), como o dono faria no app. */
async function criarToken(
  u: Usuario,
  escopos: string[] = ['lancamentos:criar', 'cadastros:ler'],
  validadeDias = 30,
): Promise<TokenApiCriadoDto> {
  const res = await u.pedir('POST', '/tokens-api', { nome: 'Agente', validadeDias, escopos });
  expect(res.status).toBe(201);
  return (await res.json()) as TokenApiCriadoDto;
}

const comToken = (
  m: Montagem,
  token: string,
  metodo: 'GET' | 'POST' | 'PUT' | 'DELETE',
  caminho: string,
  corpo?: unknown,
  cab: Record<string, string> = {},
) => pedirComo(m.app, token, { metodo, caminho, ...(corpo === undefined ? {} : { corpo }) }, cab);

describe('POST /agente/lancamentos', () => {
  test('CA-05: grava na conta do dono do token, com origem AGENTE, e o app enxerga a origem (CA-14)', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana Agente');
    const t = await criarToken(a);
    const res = await comToken(m, t.token, 'POST', '/agente/lancamentos', lancamento(a));
    expect(res.status).toBe(201);
    const criado = (await res.json()) as { id: number; origem: string; valor: number };
    expect(criado.origem).toBe('AGENTE');
    expect(criado.valor).toBe(4500);

    const [linha] = await consultar<{ USUARIO_ID: number; ORIGEM: string }>(
      m.pool,
      'SELECT usuario_id, origem FROM lancamento WHERE id = :id',
      { id: criado.id },
    );
    expect(linha).toEqual({ USUARIO_ID: a.u.id, ORIGEM: 'AGENTE' });

    // O mesmo lançamento pelo app (JWT) mostra a origem; um lançamento digitado no app é APP.
    const doApp = (await (
      await a.pedir('POST', '/lancamentos', lancamento(a, { estabelecimento: 'Padaria' }))
    ).json()) as {
      origem: string;
    };
    expect(doApp.origem).toBe('APP');
    const todos = (await (await a.pedir('GET', '/lancamentos?competencia=2026-12')).json()) as {
      itens: { id: number; origem: string }[];
    };
    expect(todos.itens.find((i) => i.id === criado.id)?.origem).toBe('AGENTE');
    const soAgente = (await (
      await a.pedir('GET', '/lancamentos?competencia=2026-12&origem=AGENTE')
    ).json()) as {
      itens: { id: number; origem: string }[];
    };
    expect(soAgente.itens.length).toBeGreaterThan(0);
    expect(soAgente.itens.every((i) => i.origem === 'AGENTE')).toBe(true);
  });

  test('CA-06: meio, responsável ou categoria de outro usuário respondem 404 igual ao inexistente e nada é gravado', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana');
    const b = await m.novoUsuario('Bruno');
    const t = await criarToken(a);
    // Controle: com referências próprias o mesmo token grava; só o alheio é recusado.
    const proprio = await comToken(
      m,
      t.token,
      'POST',
      '/agente/lancamentos',
      lancamento(a, { estabelecimento: 'Controle' }),
    );
    expect(proprio.status).toBe(201);
    const antes = await m.contar('SELECT count(*)::int AS n FROM lancamento WHERE usuario_id = :u', {
      u: a.u.id,
    });
    for (const campo of ['meioPagamentoId', 'responsavelId', 'categoriaId'] as const) {
      const alheio =
        campo === 'meioPagamentoId' ? b.contaPropria : campo === 'responsavelId' ? b.titular : b.mercado;
      const r1 = await comToken(
        m,
        t.token,
        'POST',
        '/agente/lancamentos',
        lancamento(a, { [campo]: alheio }),
      );
      const r2 = await comToken(
        m,
        t.token,
        'POST',
        '/agente/lancamentos',
        lancamento(a, { [campo]: 999_999_999 }),
      );
      expect(r1.status, campo).toBe(404);
      expect(await corpoDoProblema(r1), campo).toEqual(await corpoDoProblema(r2));
    }
    const depois = await m.contar('SELECT count(*)::int AS n FROM lancamento WHERE usuario_id = :u', {
      u: a.u.id,
    });
    expect(depois).toBe(antes);
    const deB = await m.contar('SELECT count(*)::int AS n FROM lancamento WHERE usuario_id = :u', {
      u: b.u.id,
    });
    expect(deB).toBe(0);
  });

  test('CA-09: a mesma Idempotency-Key devolve o mesmo lançamento; corpo diferente com a mesma chave é conflito', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana');
    const t = await criarToken(a);
    const chave = { 'Idempotency-Key': `agente-${crypto.randomUUID()}` };
    const r1 = await comToken(m, t.token, 'POST', '/agente/lancamentos', lancamento(a), chave);
    const r2 = await comToken(m, t.token, 'POST', '/agente/lancamentos', lancamento(a), chave);
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(r2.headers.get('Idempotency-Replayed')).toBe('true');
    expect(((await r2.json()) as { id: number }).id).toBe(((await r1.json()) as { id: number }).id);
    const n = await m.contar('SELECT count(*)::int AS n FROM lancamento WHERE usuario_id = :u', {
      u: a.u.id,
    });
    expect(n).toBe(1);
    const r3 = await comToken(
      m,
      t.token,
      'POST',
      '/agente/lancamentos',
      lancamento(a, { valor: 9999 }),
      chave,
    );
    expect(r3.status).toBe(409);
  });

  test('CA-10: possível duplicidade responde 409 sem gravar; com confirmarDuplicidade grava', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana');
    const t = await criarToken(a);
    expect((await comToken(m, t.token, 'POST', '/agente/lancamentos', lancamento(a))).status).toBe(201);
    const dup = await comToken(m, t.token, 'POST', '/agente/lancamentos', lancamento(a));
    expect(dup.status).toBe(409);
    expect((await corpoDoProblema(dup)).code).toBe('POSSIVEL_DUPLICIDADE');
    expect(
      await m.contar('SELECT count(*)::int AS n FROM lancamento WHERE usuario_id = :u', { u: a.u.id }),
    ).toBe(1);
    const confirmado = await comToken(
      m,
      t.token,
      'POST',
      '/agente/lancamentos',
      lancamento(a, { confirmarDuplicidade: true }),
    );
    expect(confirmado.status).toBe(201);
  });

  test.each([
    ['valor zero', { valor: 0 }],
    ['valor negativo', { valor: -100 }],
    ['valor fracionário', { valor: 10.5 }],
    ['estabelecimento só de símbolos', { estabelecimento: '***' }],
    ['estabelecimento vazio', { estabelecimento: '  ' }],
    ['data inexistente', { data: '2026-02-31' }],
  ])('CA-11: %s é recusado com 400, nunca 500', async (_n, extra) => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana');
    const t = await criarToken(a);
    const res = await comToken(m, t.token, 'POST', '/agente/lancamentos', lancamento(a, extra));
    expect(res.status).toBe(400);
    expect(
      await m.contar('SELECT count(*)::int AS n FROM lancamento WHERE usuario_id = :u', { u: a.u.id }),
    ).toBe(0);
  });
});

describe('credencial e escopo', () => {
  test('CA-07: o token de API não vale fora de /agente (nem em /lancamentos, /eu, /auth, /admin)', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana');
    const t = await criarToken(a);
    const rotas = [
      ['GET', '/lancamentos'],
      ['POST', '/lancamentos'],
      ['GET', '/lancamentos/padroes'],
      ['GET', '/eu'],
      ['GET', '/auth/sessoes'],
      ['GET', '/meios-pagamento'],
      ['GET', '/admin/usuarios'],
      ['GET', '/tokens-api'],
    ] as const;
    for (const [metodo, caminho] of rotas) {
      const res = await comToken(m, t.token, metodo, caminho, metodo === 'POST' ? lancamento(a) : undefined);
      expect(res.status, `${metodo} ${caminho}`).toBe(401);
    }
  });

  test('CA-07: escopo insuficiente responde 403 ESCOPO_INSUFICIENTE', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana');
    const soLer = await criarToken(a, ['cadastros:ler']);
    const soCriar = await criarToken(a, ['lancamentos:criar']);
    const r1 = await comToken(m, soLer.token, 'POST', '/agente/lancamentos', lancamento(a));
    expect(r1.status).toBe(403);
    expect((await corpoDoProblema(r1)).code).toBe('ESCOPO_INSUFICIENTE');
    const r2 = await comToken(m, soCriar.token, 'GET', '/agente/cadastros');
    expect(r2.status).toBe(403);
    expect(
      await m.contar('SELECT count(*)::int AS n FROM lancamento WHERE usuario_id = :u', { u: a.u.id }),
    ).toBe(0);
  });

  test('CA-08: desconhecido, expirado, revogado e de usuário bloqueado dão o mesmo 401', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana');
    const bloqueado = await m.novoUsuario('Bloqueada');
    const revogado = await criarToken(a);
    const expira = await criarToken(a, undefined, 1);
    const doBloqueado = await criarToken(bloqueado);
    await a.pedir('DELETE', `/tokens-api/${revogado.id}`);
    await m.pool.query(`UPDATE usuario SET status = 'BLOQUEADO' WHERE id = $1`, [bloqueado.u.id]);
    m.relogio.avancar(2 * 86_400_000);

    const corpos: unknown[] = [];
    for (const token of [`ext_${'x'.repeat(43)}`, expira.token, revogado.token, doBloqueado.token]) {
      const res = await comToken(m, token, 'GET', '/agente/cadastros');
      expect(res.status).toBe(401);
      corpos.push(await corpoDoProblema(res));
    }
    expect(new Set(corpos.map((c) => JSON.stringify(c))).size).toBe(1);
    // JWT no lugar do token de API também não entra em /agente.
    expect((await a.pedir('GET', '/agente/cadastros')).status).toBe(401);
  });

  test('CA-12: o 21º pedido no minuto recebe 429 com Retry-After, sem gastar a cota do JWT', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana');
    const t = await criarToken(a);
    for (let i = 0; i < 20; i++) {
      expect((await comToken(m, t.token, 'GET', '/agente/cadastros')).status, `pedido ${i + 1}`).toBe(200);
    }
    const estourou = await comToken(m, t.token, 'GET', '/agente/cadastros');
    expect(estourou.status).toBe(429);
    expect(estourou.headers.get('retry-after')).not.toBeNull();
    expect((await a.pedir('GET', '/lancamentos?competencia=2026-12')).status).toBe(200);
  });

  test('CA-L4: administrador tem 100 por minuto: o 101º pedido recebe 429', async () => {
    const m = await montarLedger();
    const adm = await m.novoUsuario('Admin');
    await m.pool.query(`UPDATE usuario SET papel = 'ADMIN' WHERE id = $1`, [adm.u.id]);
    const t = await criarToken(adm);
    for (let i = 0; i < 100; i++) {
      expect((await comToken(m, t.token, 'GET', '/agente/cadastros')).status, `pedido ${i + 1}`).toBe(200);
    }
    expect((await comToken(m, t.token, 'GET', '/agente/cadastros')).status).toBe(429);
  });

  test('CA-L5: ajuste individual por minuto prevalece sobre o padrão do papel', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana');
    await m.pool.query('UPDATE usuario SET limite_token_minuto = 3 WHERE id = $1', [a.u.id]);
    const t = await criarToken(a);
    for (let i = 0; i < 3; i++) {
      expect((await comToken(m, t.token, 'GET', '/agente/cadastros')).status).toBe(200);
    }
    expect((await comToken(m, t.token, 'GET', '/agente/cadastros')).status).toBe(429);
  });

  test('CA-L6: ajuste individual por dia vale mesmo com a cota por minuto sobrando', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana');
    await m.pool.query('UPDATE usuario SET limite_token_dia = 2 WHERE id = $1', [a.u.id]);
    const t = await criarToken(a);
    expect((await comToken(m, t.token, 'GET', '/agente/cadastros')).status).toBe(200);
    expect((await comToken(m, t.token, 'GET', '/agente/cadastros')).status).toBe(200);
    expect((await comToken(m, t.token, 'GET', '/agente/cadastros')).status).toBe(429);
  });

  test('CA-15: token e cabeçalho Authorization nunca aparecem no log', async () => {
    const linhas: string[] = [];
    const logger = criarLogger('debug', { write: (s: string) => void linhas.push(s) });
    const m = await montarLedger({ logger });
    const a = await m.novoUsuario('Ana');
    const t = await criarToken(a);
    expect((await comToken(m, t.token, 'POST', '/agente/lancamentos', lancamento(a))).status).toBe(201);
    expect((await comToken(m, `ext_${'y'.repeat(43)}`, 'GET', '/agente/cadastros')).status).toBe(401);
    await comToken(m, `ext_${'y'.repeat(43)}`, 'GET', '/agente/cadastros');
    const tudo = linhas.join('\n');
    const hash = new Bun.CryptoHasher('sha256').update(t.token).digest('hex');
    expect(tudo).not.toContain(t.token);
    expect(tudo).not.toContain(hash);
    expect(tudo).not.toContain(`ext_${'y'.repeat(43)}`);
    expect(tudo.toLowerCase()).not.toContain('bearer ');
  });
});

describe('pendências do token de API (T2-O1, ADR-15)', () => {
  test('T2-O1 CA-11: sem ajuste, o 301º pedido do dia recebe 429 mesmo com a cota por minuto sobrando', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana');
    await m.pool.query('UPDATE usuario SET limite_token_minuto = 1000 WHERE id = $1', [a.u.id]);
    const t = await criarToken(a, ['cadastros:ler']);
    for (let i = 0; i < 300; i++) {
      const r = await comToken(m, t.token, 'GET', '/agente/cadastros');
      if (r.status !== 200) throw new Error(`pedido ${i + 1} respondeu ${r.status}`);
    }
    const estourou = await comToken(m, t.token, 'GET', '/agente/cadastros');
    expect(estourou.status).toBe(429);
    expect(estourou.headers.get('retry-after')).not.toBeNull();
  });

  test('T2-O1 CA-11: o 301º token desconhecido do mesmo IP em 15 min recebe 429, antes de tocar o banco', async () => {
    const m = await montarLedger({ comCredito: false });
    const falso = (i: number) => `ext_${String(i).padStart(40, '0')}`;
    for (let i = 0; i < 300; i++) {
      const r = await comToken(m, falso(i), 'GET', '/agente/cadastros');
      if (r.status !== 401) throw new Error(`tentativa ${i + 1} respondeu ${r.status}`);
    }
    expect((await comToken(m, falso(301), 'GET', '/agente/cadastros')).status).toBe(429);
  });

  test('T2-O1 CA-07 (varredura): o token de API é recusado com 401 em TODA rota de sessão ou de admin do app', async () => {
    const m = await montarLedger({ comCredito: false });
    const a = await m.novoUsuario('Ana');
    const t = await criarToken(a);
    const rotas = (m.app as unknown as AppComRotas).routes;
    const guardas = rotas
      .filter((r) => r.path.endsWith('/*') && acessoDe(r.handler))
      .map((r) => ({ prefixo: r.path.slice(0, -1), nivel: acessoDe(r.handler) }));
    const exigeSessao = new Map<string, string>();
    for (const r of rotas) {
      if (r.method === 'ALL' || r.path.endsWith('/*')) continue;
      const chave = `${r.method} ${r.path}`;
      const nivel = acessoDe(r.handler) ?? guardas.find((g) => r.path.startsWith(g.prefixo))?.nivel;
      if (nivel === 'usuario' || nivel === 'admin') exigeSessao.set(chave, nivel);
    }
    expect(exigeSessao.size).toBeGreaterThan(40);
    for (const chave of exigeSessao.keys()) {
      const [metodo, caminho] = chave.split(' ') as [string, string];
      const res = await m.app.request(caminho.replace(/:[A-Za-z]+/g, '1'), {
        method: metodo,
        headers: { Authorization: `Bearer ${t.token}`, 'X-Real-IP': '198.51.100.201' },
      });
      expect(res.status, `${chave} aceitou o token de API`).toBe(401);
    }
  });

  test.each([
    ['FIM_CICLO', '2026-12-12', '2027-01'],
    ['INICIO_CICLO', '2026-12-12', '2026-12'],
    ['INICIO_CICLO', '2026-12-10', '2026-11'],
  ])(
    'T2-O1 CA-12: com a convenção %s, a compra de %s cai na mesma competência (%s) no app e no agente',
    async (convencao, data, esperada) => {
      const m = await montarLedger();
      const a = m; // o usuário-base é dono do cartão `m.credito`
      const prefs = (await (await a.pedir('GET', '/preferencias')).json()) as Record<string, unknown>;
      expect(
        (await a.pedir('PUT', '/preferencias', { ...prefs, convencaoCompetencia: convencao })).status,
      ).toBe(200);
      const t = await criarToken(a);
      const base = lancamento(a, { meioPagamentoId: m.credito, data });
      const doApp = (await (
        await a.pedir('POST', '/lancamentos', { ...base, estabelecimento: 'Via app' })
      ).json()) as {
        competencia: string;
      };
      const res = await comToken(m, t.token, 'POST', '/agente/lancamentos', {
        ...base,
        estabelecimento: 'Via agente',
      });
      expect(res.status).toBe(201);
      const doAgente = (await res.json()) as { competencia: string };
      expect(doApp.competencia).toBe(esperada);
      expect(doAgente.competencia).toBe(doApp.competencia);
    },
  );

  test('T2-O1 CA-13: meio ou responsável inativo é recusado no agente como no app, sem gravar', async () => {
    const m = await montarLedger();
    const a = m; // o usuário-base é dono do cartão `m.credito`
    const t = await criarToken(a);
    const outro = (await (await a.pedir('POST', '/responsaveis', { nome: 'Sem uso' })).json()) as {
      id: number;
    };
    expect((await a.pedir('POST', `/responsaveis/${outro.id}/inativar`)).status).toBe(200);
    expect((await a.pedir('POST', `/meios-pagamento/${m.credito}/inativar`)).status).toBe(200);
    const antes = await m.contar('SELECT COUNT(*) AS n FROM lancamento WHERE usuario_id = :u', { u: a.u.id });
    for (const extra of [{ responsavelId: outro.id }, { meioPagamentoId: m.credito }]) {
      const corpo = lancamento(a, extra);
      const app = await a.pedir('POST', '/lancamentos', corpo);
      const agente = await comToken(m, t.token, 'POST', '/agente/lancamentos', corpo);
      expect(app.status).toBe(422);
      expect(agente.status).toBe(app.status);
      expect((await corpoDoProblema(agente)).code).toBe((await corpoDoProblema(app)).code);
    }
    const depois = await m.contar('SELECT COUNT(*) AS n FROM lancamento WHERE usuario_id = :u', {
      u: a.u.id,
    });
    expect(depois).toBe(antes);
  });
});

describe('GET /agente/cadastros', () => {
  test('CA-13: devolve só os cadastros ativos do dono e os padrões', async () => {
    const m = await montarLedger({ comCredito: false });
    const a = await m.novoUsuario('Ana');
    const b = await m.novoUsuario('Bruno');
    const inativar = (await a.pedir('POST', '/categorias', { nome: 'Velha' })).json() as Promise<{
      id: number;
    }>;
    const velha = await inativar;
    await a.pedir('POST', `/categorias/${velha.id}/inativar`);
    const t = await criarToken(a, ['cadastros:ler']);

    const res = await comToken(m, t.token, 'GET', '/agente/cadastros');
    expect(res.status).toBe(200);
    const corpo = (await res.json()) as {
      meios: { id: number; nome: string; tipo: string }[];
      responsaveis: { id: number; nome: string }[];
      categorias: { id: number; nome: string }[];
      padroes: { meioPagamentoId: number | null; responsavelId: number | null; hoje: string };
    };
    expect(corpo.meios.map((x) => x.id)).toContain(a.contaPropria);
    expect(corpo.meios.map((x) => x.id)).not.toContain(b.contaPropria);
    expect(corpo.responsaveis.map((x) => x.id)).toEqual([a.titular]);
    expect(corpo.categorias.map((x) => x.id)).toContain(a.mercado);
    expect(corpo.categorias.map((x) => x.id)).not.toContain(velha.id);
    expect(corpo.categorias.map((x) => x.id)).not.toContain(b.mercado);
    expect(corpo.padroes.hoje).toBe('2026-12-07');
    expect(corpo.padroes.responsavelId).toBe(a.titular);
  });
});

describe('agente e abastecimento (funcionalidade 8, F5)', () => {
  test('CA-23: o token grava lançamento com veiculoId, km e preço, com as mesmas validações do app', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana');
    const t = await criarToken(a);
    const veiculo = (await (await a.pedir('POST', '/veiculos', { nome: 'Civic' })).json()) as { id: number };
    const gasolina = (await (
      await a.pedir('POST', '/categorias', { nome: 'Gasolina', combustivel: true })
    ).json()) as { id: number };

    const cadastros = (await (await comToken(m, t.token, 'GET', '/agente/cadastros')).json()) as {
      veiculos: { id: number; nome: string; combustivelPadrao: string }[];
      categorias: { id: number; combustivel: boolean }[];
    };
    expect(cadastros.veiculos).toEqual([{ id: veiculo.id, nome: 'Civic', combustivelPadrao: 'GASOLINA' }]);
    expect(cadastros.categorias.find((c) => c.id === gasolina.id)?.combustivel).toBe(true);

    const corpo = lancamento(a, {
      valor: 20000,
      categoriaId: gasolina.id,
      abastecimento: { veiculoId: veiculo.id, odometroKm: 45000, precoLitro: 5899 },
    });
    const res = await comToken(m, t.token, 'POST', '/agente/lancamentos', corpo);
    expect(res.status).toBe(201);
    const criado = (await res.json()) as { abastecimento: { litros: number; tanqueCheio: boolean } | null };
    expect(criado.abastecimento).toMatchObject({ litros: 33904, tanqueCheio: true });

    // Odômetro retrocedido: mesma regra do app (RN-VEI-04).
    const incoerente = await comToken(
      m,
      t.token,
      'POST',
      '/agente/lancamentos',
      lancamento(a, {
        valor: 20000,
        data: '2026-12-08',
        categoriaId: gasolina.id,
        abastecimento: { veiculoId: veiculo.id, odometroKm: 100, precoLitro: 5899 },
      }),
    );
    expect(incoerente.status).toBe(422);
    expect((await corpoDoProblema(incoerente)).code).toBe('ODOMETRO_INCOERENTE');
  });

  test('veículo de outro usuário no token responde 404 (RN-ISO-01)', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana');
    const b = await m.novoUsuario('Bia');
    const t = await criarToken(a);
    const alheio = (await (await b.pedir('POST', '/veiculos', { nome: 'Alheio' })).json()) as { id: number };
    const gasolina = (await (
      await a.pedir('POST', '/categorias', { nome: 'Gasolina', combustivel: true })
    ).json()) as { id: number };
    const res = await comToken(
      m,
      t.token,
      'POST',
      '/agente/lancamentos',
      lancamento(a, {
        categoriaId: gasolina.id,
        abastecimento: { veiculoId: alheio.id, odometroKm: 1000, precoLitro: 5000 },
      }),
    );
    expect(res.status).toBe(404);
  });
});

describe('T2-O2 CA-17: token de API não serve nas rotas de leitura novas', () => {
  test('categorias do ano, projeção e sugestões respondem 401 ao token de API e ao pedido sem credencial', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana Leitura');
    const t = await criarToken(a);
    for (const caminho of ['/relatorios/anual/categorias?ano=2026', '/projecao', '/recorrencias/sugestoes']) {
      expect((await comToken(m, t.token, 'GET', caminho)).status, caminho).toBe(401);
      expect((await m.app.request(`/api/v1${caminho}`)).status, caminho).toBe(401);
    }
  });
});
