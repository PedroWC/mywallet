import { expect } from 'bun:test';
import type { AppHono } from '../../src/infra/http/app';
import type { Pool } from '../../src/infra/oracle/pool';
import { UnitOfWorkOracle } from '../../src/infra/oracle/unit-of-work';
import { OnboardingOracle } from '../../src/modules/registry/infra/onboarding-oracle';
import { ok } from '../../src/shared-kernel';
import { criarUsuarioDeTeste, emitirAccessToken, type UsuarioDeTeste } from './usuarios';

export type RequisicaoDeTeste = {
  metodo: 'GET' | 'POST' | 'PUT' | 'DELETE';
  caminho: string;
  corpo?: unknown;
};

/** Faz a requisição em `/api/v1` autenticada com o token dado. */
export function pedirComo(
  app: AppHono,
  token: string,
  r: RequisicaoDeTeste,
  cabecalhos: Record<string, string> = {},
): Promise<Response> {
  return Promise.resolve(
    app.request(`/api/v1${r.caminho}`, {
      method: r.metodo,
      headers: {
        'X-Real-IP': '198.51.100.99',
        Authorization: `Bearer ${token}`,
        ...(r.corpo === undefined ? {} : { 'content-type': 'application/json' }),
        ...cabecalhos,
      },
      ...(r.corpo === undefined ? {} : { body: JSON.stringify(r.corpo) }),
    }),
  );
}

async function problema(res: Response): Promise<Record<string, unknown>> {
  const { request_id: _ignorado, ...resto } = (await res.json()) as Record<string, unknown>;
  return resto;
}

/**
 * RNF-05 / RN-ISO-01..03: para cada rota, o recurso alheio responde 404
 * `RECURSO_NAO_ENCONTRADO` com corpo igual ao de um id inexistente (exceto `request_id`).
 */
export async function esperarNaoEncontradoIndistinguivel(
  app: AppHono,
  tokenIntruso: string,
  rotas: (id: number) => RequisicaoDeTeste[],
  idAlheio: number,
  idInexistente = 999_999_999,
): Promise<void> {
  const alheias = rotas(idAlheio);
  const nenhuma = rotas(idInexistente);
  expect(alheias.length).toBeGreaterThan(0);
  for (const [i, rota] of alheias.entries()) {
    const rotulo = `${rota.metodo} ${rota.caminho}`;
    const alheio = await pedirComo(app, tokenIntruso, rota);
    const inexistente = await pedirComo(app, tokenIntruso, nenhuma[i] as RequisicaoDeTeste);
    expect(alheio.status, rotulo).toBe(404);
    const corpoAlheio = await problema(alheio);
    expect(corpoAlheio.code, rotulo).toBe('RECURSO_NAO_ENCONTRADO');
    const corpoNenhum = await problema(inexistente);
    expect(inexistente.status, rotulo).toBe(404);
    // Normaliza o id ecoado (se houver) para comparar só o formato.
    const norm = (o: Record<string, unknown>, id: number) =>
      JSON.parse(JSON.stringify(o).replaceAll(String(id), '<id>'));
    expect(norm(corpoAlheio, idAlheio), rotulo).toEqual(norm(corpoNenhum, idInexistente));
  }
}

export type RecursoFinanceiro = {
  nome: string;
  criar(app: AppHono, token: string): Promise<number>;
  ler(id: number): RequisicaoDeTeste;
  rotas(id: number): RequisicaoDeTeste[];
};

async function criarVia(app: AppHono, token: string, r: RequisicaoDeTeste): Promise<number> {
  const res = await pedirComo(app, token, r);
  expect(res.status, `${r.metodo} ${r.caminho}`).toBe(201);
  return ((await res.json()) as { id: number }).id;
}

async function primeiroId(app: AppHono, token: string, caminho: string, nome?: string): Promise<number> {
  const { itens } = (await (await pedirComo(app, token, { metodo: 'GET', caminho })).json()) as {
    itens: { id: number; nome: string }[];
  };
  const item = nome ? itens.find((i) => i.nome.startsWith(nome)) : itens[0];
  return (item as { id: number }).id;
}

function recursoDeCadastro(
  nome: string,
  base: string,
  corpo: () => unknown,
  corpoNovo: unknown,
): RecursoFinanceiro {
  return {
    nome,
    criar: (app, token) => criarVia(app, token, { metodo: 'POST', caminho: base, corpo: corpo() }),
    ler: () => ({ metodo: 'GET', caminho: `${base}?incluirInativos=true` }),
    rotas: (id) => [
      { metodo: 'PUT', caminho: `${base}/${id}`, corpo: corpoNovo },
      { metodo: 'POST', caminho: `${base}/${id}/inativar` },
      { metodo: 'POST', caminho: `${base}/${id}/reativar` },
      { metodo: 'DELETE', caminho: `${base}/${id}` },
    ],
  };
}

const sufixo = () => crypto.randomUUID().slice(0, 6);

export const RECURSOS_FINANCEIROS: ReadonlyArray<RecursoFinanceiro> = [
  recursoDeCadastro(
    'meio de pagamento',
    '/meios-pagamento',
    () => ({ nome: `Pix ${sufixo()}`, tipo: 'PIX' }),
    { nome: 'Pix Invasor', tipo: 'PIX' },
  ),
  recursoDeCadastro('responsável', '/responsaveis', () => ({ nome: `Resp ${sufixo()}` }), {
    nome: 'Invasor',
  }),
  recursoDeCadastro('categoria', '/categorias', () => ({ nome: `Cat ${sufixo()}` }), {
    nome: 'Invasora',
    grupoOrcamento: null,
  }),
  {
    nome: 'lançamento',
    async criar(app, token) {
      const meio = await primeiroId(app, token, '/meios-pagamento');
      const responsavel = await primeiroId(app, token, '/responsaveis');
      return criarVia(app, token, {
        metodo: 'POST',
        caminho: '/lancamentos',
        corpo: {
          valor: 1234,
          estabelecimento: 'Isolamento Teste',
          meioPagamentoId: meio,
          responsavelId: responsavel,
        },
      });
    },
    ler: (id) => ({ metodo: 'GET', caminho: `/lancamentos/${id}` }),
    rotas: (id) => [
      { metodo: 'GET', caminho: `/lancamentos/${id}` },
      {
        metodo: 'PUT',
        caminho: `/lancamentos/${id}`,
        corpo: {
          valor: 1,
          estabelecimento: 'Invasor',
          data: '2026-12-01',
          meioPagamentoId: 1,
          responsavelId: 1,
        },
      },
      { metodo: 'DELETE', caminho: `/lancamentos/${id}` },
    ],
  },
];

export type UsuarioComToken = {
  usuario: UsuarioDeTeste;
  token: string;
  meio: number;
  titular: number;
};

async function comOnboarding(
  pool: Pool,
  papel: 'USER' | 'ADMIN',
  nome: string,
): Promise<UsuarioComToken & { id: number }> {
  const u = await criarUsuarioDeTeste(pool, { papel, nome });
  const r = await new UnitOfWorkOracle(pool).executar(async (cx) => {
    await new OnboardingOracle().garantir(cx, u.id, u.nome);
    return ok(undefined);
  });
  if (!r.ok) throw r.erro;
  return { usuario: u, id: u.id, token: await emitirAccessToken(u), meio: 0, titular: 0 };
}

/** A e B (USER) e C (ADMIN), todos com onboarding; `meio` e `titular` já resolvidos. */
export async function usuariosComOnboarding(pool: Pool) {
  const { criarAppDeTeste } = await import('./usuarios');
  const app = await criarAppDeTeste();
  const completar = async (u: UsuarioComToken & { id: number }) => {
    u.meio = await primeiroId(app, u.token, '/meios-pagamento');
    u.titular = await primeiroId(app, u.token, '/responsaveis');
    return u;
  };
  const a = await completar(await comOnboarding(pool, 'USER', 'Ana Isolamento'));
  const b = await completar(await comOnboarding(pool, 'USER', 'Bruno Isolamento'));
  const adminC = await completar(await comOnboarding(pool, 'ADMIN', 'Carla Admin'));
  return { a, b, adminC };
}
