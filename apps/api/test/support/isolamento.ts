import { expect } from 'bun:test';
import type { AppHono } from '../../src/infra/http/app';
import type { Pool } from '../../src/infra/postgres/pool';
import { UnitOfWorkPostgres } from '../../src/infra/postgres/unit-of-work';
import { OnboardingPostgres } from '../../src/modules/registry/infra/onboarding-postgres';
import { ok } from '../../src/shared-kernel';
import { formularioDaFatura, pdfDeFatura } from './fatura';
import { criarUsuarioDeTeste, emitirAccessToken, type UsuarioDeTeste } from './usuarios';

export type RequisicaoDeTeste = {
  metodo: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  caminho: string;
  corpo?: unknown;
  /** Multipart (ex.: upload da planilha); excludente com `corpo`. */
  formulario?: () => FormData;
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
      ...(r.formulario ? { body: r.formulario() } : {}),
    }),
  );
}

/** Corpo problem+json sem `request_id` (varia por requisição). */
export async function corpoDoProblema(res: Response): Promise<Record<string, unknown>> {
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
    const corpoAlheio = await corpoDoProblema(alheio);
    expect(corpoAlheio.code, rotulo).toBe('RECURSO_NAO_ENCONTRADO');
    expect(inexistente.status, rotulo).toBe(404);
    expect(alheio.headers.get('content-type'), rotulo).toBe(inexistente.headers.get('content-type'));
    expect(corpoAlheio, rotulo).toEqual(await corpoDoProblema(inexistente));
  }
}

export type RecursoFinanceiro = {
  nome: string;
  criar(app: AppHono, token: string): Promise<number>;
  ler(id: number): RequisicaoDeTeste;
  /** `ctx` traz referências válidas do solicitante, para o 404 vir só do recurso alheio. */
  rotas(id: number, ctx: ReferenciasDoUsuario): RequisicaoDeTeste[];
};

export type ReferenciasDoUsuario = { meio: number; titular: number; categoria: number };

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
  extras: (id: number) => RequisicaoDeTeste[] = () => [],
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
      ...extras(id),
    ],
  };
}

const sufixo = () => crypto.randomUUID().slice(0, 6);

/** Acerto → responsável dele (o extrato é lido por responsável). */
const responsavelDoAcerto = new Map<number, number>();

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
  recursoDeCadastro(
    'veículo',
    '/veiculos',
    () => ({ nome: `Carro ${sufixo()}` }),
    {
      nome: 'Carro Invasor',
      combustivelPadrao: 'GASOLINA',
    },
    (id) => [{ metodo: 'GET', caminho: `/veiculos/${id}/estatisticas` }],
  ),
  {
    nome: 'teto da categoria',
    criar: (app, token) =>
      criarVia(app, token, { metodo: 'POST', caminho: '/categorias', corpo: { nome: `Teto ${sufixo()}` } }),
    ler: () => ({ metodo: 'GET', caminho: '/tetos' }),
    rotas: (id) => [{ metodo: 'PUT', caminho: `/tetos/${id}`, corpo: { valor: 100 } }],
  },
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
    rotas: (id, ctx) => [
      { metodo: 'GET', caminho: `/lancamentos/${id}` },
      {
        metodo: 'PUT',
        caminho: `/lancamentos/${id}`,
        corpo: {
          valor: 1,
          estabelecimento: 'Invasor',
          data: '2026-12-01',
          meioPagamentoId: ctx.meio,
          responsavelId: ctx.titular,
          categoriaId: ctx.categoria,
        },
      },
      { metodo: 'PUT', caminho: `/lancamentos/${id}/categoria`, corpo: { categoriaId: ctx.categoria } },
      { metodo: 'PUT', caminho: `/lancamentos/${id}/competencia`, corpo: { competencia: '2027-01' } },
      {
        metodo: 'PUT',
        caminho: '/lancamentos/lote',
        corpo: { ids: [id], categoriaId: ctx.categoria },
      },
      { metodo: 'DELETE', caminho: `/lancamentos/${id}` },
      { metodo: 'POST', caminho: `/lancamentos/${id}/restaurar` },
    ],
  },
  {
    nome: 'etiqueta',
    criar: (app, token) =>
      criarVia(app, token, { metodo: 'POST', caminho: '/etiquetas', corpo: { nome: `Etq ${sufixo()}` } }),
    ler: () => ({ metodo: 'GET', caminho: '/etiquetas' }),
    rotas: (id) => [
      { metodo: 'PATCH', caminho: `/etiquetas/${id}`, corpo: { nome: 'Invasora' } },
      { metodo: 'DELETE', caminho: `/etiquetas/${id}` },
    ],
  },
  {
    nome: 'parcelamento',
    async criar(app, token) {
      const meio = await primeiroId(app, token, '/meios-pagamento');
      const responsavel = await primeiroId(app, token, '/responsaveis');
      return criarVia(app, token, {
        metodo: 'POST',
        caminho: '/parcelamentos',
        corpo: {
          estabelecimento: `Parcelado ${sufixo()}`,
          valorParcela: 10000,
          totalParcelas: 3,
          dataCompra: '2026-12-01',
          meioPagamentoId: meio,
          responsavelId: responsavel,
        },
      });
    },
    ler: (id) => ({ metodo: 'GET', caminho: `/parcelamentos/${id}` }),
    rotas: (id, ctx) => [
      { metodo: 'GET', caminho: `/parcelamentos/${id}` },
      {
        metodo: 'PUT',
        caminho: `/parcelamentos/${id}`,
        corpo: { valorParcela: 1, responsavelId: ctx.titular, categoriaId: ctx.categoria },
      },
      { metodo: 'POST', caminho: `/parcelamentos/${id}/cancelar` },
    ],
  },
  {
    nome: 'recorrência',
    async criar(app, token) {
      const meio = await primeiroId(app, token, '/meios-pagamento');
      const responsavel = await primeiroId(app, token, '/responsaveis');
      return criarVia(app, token, {
        metodo: 'POST',
        caminho: '/recorrencias',
        corpo: {
          descricao: `Fixo ${sufixo()}`,
          valorPadrao: 9990,
          diaMes: 10,
          meioPagamentoId: meio,
          responsavelId: responsavel,
          inicioCompetencia: '2026-12',
        },
      });
    },
    ler: () => ({ metodo: 'GET', caminho: '/recorrencias' }),
    rotas: (id, ctx) => [
      {
        metodo: 'PUT',
        caminho: `/recorrencias/${id}`,
        corpo: {
          descricao: 'Invasor',
          valorPadrao: 1,
          diaMes: 1,
          meioPagamentoId: ctx.meio,
          responsavelId: ctx.titular,
          inicioCompetencia: '2026-12',
        },
      },
      { metodo: 'POST', caminho: `/recorrencias/${id}/pausar` },
      { metodo: 'POST', caminho: `/recorrencias/${id}/retomar` },
      { metodo: 'POST', caminho: `/recorrencias/${id}/encerrar`, corpo: { fimCompetencia: '2027-01' } },
      { metodo: 'DELETE', caminho: `/recorrencias/${id}` },
    ],
  },
  {
    nome: 'fatura',
    /** Meio crédito novo (fechamento 31) e um PDF sintético único (hash novo a cada chamada). */
    async criar(app, token) {
      const meio = await criarVia(app, token, {
        metodo: 'POST',
        caminho: '/meios-pagamento',
        corpo: { nome: `Crédito ${sufixo()}`, tipo: 'CREDITO', diaFechamento: 31, diaVencimento: 7 },
      });
      const res = await pedirComo(app, token, {
        metodo: 'POST',
        caminho: '/faturas/importar',
        formulario: () =>
          formularioDaFatura(pdfDeFatura(['05/12 ISOLAMENTO LOJA 12,34'], '12,34'), {
            meioPagamentoId: meio,
            competencia: '2026-12',
          }),
      });
      expect(res.status, 'POST /faturas/importar').toBe(201);
      return ((await res.json()) as { fatura: { id: number } }).fatura.id;
    },
    ler: (id) => ({ metodo: 'GET', caminho: `/faturas/${id}` }),
    // O laço genérico só prova a rota da fatura (o item `1` não existe): o isolamento das rotas de
    // item com fatura e item reais está no teste dedicado de `financeiro.int.test.ts`.
    rotas: (id) => [
      { metodo: 'GET', caminho: `/faturas/${id}` },
      { metodo: 'GET', caminho: `/faturas/${id}/itens/1/candidatos` },
      { metodo: 'PATCH', caminho: `/faturas/${id}/itens/1`, corpo: { acao: 'IGNORAR' } },
      { metodo: 'POST', caminho: `/faturas/${id}/reprocessar` },
      { metodo: 'POST', caminho: `/faturas/${id}/fechar`, corpo: { nota: 'x' } },
      { metodo: 'POST', caminho: `/faturas/${id}/reabrir` },
      { metodo: 'DELETE', caminho: `/faturas/${id}` },
    ],
  },
  {
    nome: 'acerto',
    /** Responsável novo + acerto; guarda o responsável do acerto para a leitura do extrato. */
    async criar(app, token) {
      const responsavelId = await criarVia(app, token, {
        metodo: 'POST',
        caminho: '/responsaveis',
        corpo: { nome: `Acerto ${sufixo()}` },
      });
      const id = await criarVia(app, token, {
        metodo: 'POST',
        caminho: `/a-receber/${responsavelId}/acertos`,
        corpo: { valor: 100, data: '2026-12-01', sentido: 'RECEBIDO' },
      });
      responsavelDoAcerto.set(id, responsavelId);
      return id;
    },
    ler: (id) => ({ metodo: 'GET', caminho: `/a-receber/${responsavelDoAcerto.get(id)}` }),
    rotas: (id) => [{ metodo: 'DELETE', caminho: `/a-receber/acertos/${id}` }],
  },
  {
    nome: 'a receber do responsável',
    criar: (app, token) =>
      criarVia(app, token, {
        metodo: 'POST',
        caminho: '/responsaveis',
        corpo: { nome: `Devedor ${sufixo()}` },
      }),
    ler: () => ({ metodo: 'GET', caminho: '/a-receber' }),
    rotas: (id) => [
      { metodo: 'GET', caminho: `/a-receber/${id}` },
      {
        metodo: 'POST',
        caminho: `/a-receber/${id}/acertos`,
        corpo: { valor: 100, data: '2026-12-01', sentido: 'RECEBIDO' },
      },
    ],
  },
];

export type UsuarioComToken = ReferenciasDoUsuario & { usuario: UsuarioDeTeste; token: string };

async function comOnboarding(app: AppHono, pool: Pool, papel: 'USER' | 'ADMIN', nome: string) {
  const u = await criarUsuarioDeTeste(pool, { papel, nome });
  const r = await new UnitOfWorkPostgres(pool).executar(async (cx) => {
    await new OnboardingPostgres().garantir(cx, u.id, u.nome);
    return ok(undefined);
  });
  if (!r.ok) throw r.erro;
  const token = await emitirAccessToken(u);
  return {
    usuario: u,
    token,
    meio: await primeiroId(app, token, '/meios-pagamento'),
    titular: await primeiroId(app, token, '/responsaveis'),
    categoria: await primeiroId(app, token, '/categorias'),
  } satisfies UsuarioComToken;
}

/** A e B (USER) e C (ADMIN), todos com onboarding e referências próprias resolvidas. */
export async function usuariosComOnboarding(app: AppHono, pool: Pool) {
  const a = await comOnboarding(app, pool, 'USER', 'Ana Isolamento');
  const b = await comOnboarding(app, pool, 'USER', 'Bruno Isolamento');
  const adminC = await comOnboarding(app, pool, 'ADMIN', 'Carla Admin');
  return { a, b, adminC };
}
