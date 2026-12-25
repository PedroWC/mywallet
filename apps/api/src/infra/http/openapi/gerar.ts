import { CODIGOS, VERSAO_CONTRATO } from '@extrato/shared';
import { z } from 'zod';
import { acessoDe, type NivelAcesso, validacaoDe } from '../validacao';
import { CATALOGO, type EntradaCatalogo, type Multipart } from './catalogo';

const PREFIXO = '/api/v1';
const METODOS_HTTP = ['get', 'put', 'post', 'delete', 'patch'] as const;

/** O que o gerador precisa do Hono: a lista de rotas registradas. */
export type AppComRotas = { routes: readonly { method: string; path: string; handler: unknown }[] };

type Json = Record<string, unknown>;
type Parametro = {
  name: string;
  in: 'path' | 'query' | 'header';
  required: boolean;
  schema: Json;
  description?: string;
};

const TAGS: Record<string, string> = {
  health: 'Operação',
  ready: 'Operação',
  auth: 'Autenticação e conta',
  eu: 'Autenticação e conta',
  'tokens-api': 'Tokens de API',
  agente: 'Agente externo',
  convites: 'Convites',
  admin: 'Administração',
  'meios-pagamento': 'Cadastros',
  responsaveis: 'Cadastros',
  categorias: 'Cadastros',
  veiculos: 'Cadastros',
  preferencias: 'Cadastros',
  lancamentos: 'Lançamentos',
  recorrencias: 'Fixos',
  parcelamentos: 'Parcelas',
  'a-receber': 'A receber',
  mes: 'Resumo do mês',
  reserva: 'Reserva',
  tetos: 'Tetos por categoria',
  relatorios: 'Relatórios',
  importacoes: 'Importação da planilha',
  faturas: 'Faturas',
};

const ORDEM_DAS_TAGS = [...new Set(Object.values(TAGS))];

const DESCRICAO_DA_API = `API do Extrato, app de orçamento pessoal e familiar.

**Convenções**
- **Autenticação:** \`Authorization: Bearer <access token>\`, obtido em \`POST /auth/login\`. O refresh token vai em cookie \`HttpOnly\`.
- **Isolamento:** todo dado financeiro pertence a um usuário, que vem **do token**, nunca do corpo ou da URL. Recurso de outro usuário responde **404**, igual ao inexistente. O administrador não acessa dados financeiros de ninguém.
- **Dinheiro:** inteiros em **centavos** (\`1590\` = R$ 15,90).
- **Datas:** datas de negócio no formato \`AAAA-MM-DD\` e competência como \`AAAA-MM\`, no fuso \`America/Campo_Grande\`.
- **Erros:** \`application/problem+json\` (RFC 7807/9457) com um \`code\` estável em MAIÚSCULAS_COM_SUBLINHADO.
- **Respostas de sucesso:** o formato do corpo está nos DTOs de \`packages/shared/src/<módulo>/dtos.ts\`.
- **Gerado do código:** caminhos, parâmetros, corpos e consultas saem das rotas e dos schemas zod que o servidor aplica; este arquivo é regenerado por \`bun run openapi\` e conferido na CI.`;

/** JSON Schema (2020-12) do que o servidor ACEITA, a partir do schema zod da rota. */
function jsonSchemaDeEntrada(schema: z.ZodType): Json {
  const js = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Json;
  delete js.$schema;
  return js;
}

function ehObjeto(js: Json): js is Json & { properties?: Record<string, Json>; required?: string[] } {
  return js.type === 'object';
}

function tipoDeParametroDeCaminho(nome: string): Json {
  return /id$/i.test(nome) ? { type: 'integer', minimum: 1 } : { type: 'string' };
}

function parametrosDaQuery(schema: z.ZodType): Parametro[] {
  const js = jsonSchemaDeEntrada(schema);
  if (!ehObjeto(js)) return [];
  const obrigatorios = new Set(js.required ?? []);
  return Object.entries(js.properties ?? {}).map(([name, s]) => ({
    name,
    in: 'query',
    required: obrigatorios.has(name),
    schema: s,
  }));
}

function corpoMultipart(m: Multipart): Json {
  const properties: Record<string, Json> = {
    arquivo: { type: 'string', format: 'binary', description: m.arquivo },
  };
  const required = ['arquivo'];
  if (m.campos) {
    const js = jsonSchemaDeEntrada(m.campos);
    if (ehObjeto(js)) {
      Object.assign(properties, js.properties ?? {});
      required.push(...(js.required ?? []));
    }
  }
  for (const [nome, extra] of Object.entries(m.extras ?? {})) {
    properties[nome] = {
      type: 'string',
      description: extra.descricao,
      ...(extra.schema
        ? { contentMediaType: 'application/json', contentSchema: jsonSchemaDeEntrada(extra.schema) }
        : {}),
    };
    if (extra.obrigatorio) required.push(nome);
  }
  return {
    required: true,
    content: { 'multipart/form-data': { schema: { type: 'object', properties, required } } },
  };
}

function resposta(descricao: string): Json {
  return {
    description: descricao,
    content: { 'application/problem+json': { schema: { $ref: '#/components/schemas/Problema' } } },
  };
}

function idDaOperacao(metodo: string, caminho: string): string {
  const partes = caminho
    .replace(PREFIXO, '')
    .split('/')
    .filter(Boolean)
    .map((p) => (p.startsWith('{') ? `por_${p.slice(1, -1)}` : p.replace(/-/g, '_')));
  return [metodo, ...partes].join('_');
}

type Operacao = {
  metodo: (typeof METODOS_HTTP)[number];
  caminho: string; // formato OpenAPI: /api/v1/lancamentos/{id}
  chave: string; // formato do catálogo: "GET /lancamentos/:id"
  handlers: unknown[];
};

/** Operações únicas registradas no app (um middleware vira uma entrada de rota própria no Hono). */
function operacoesDoApp(app: AppComRotas): {
  operacoes: Operacao[];
  guardas: { prefixo: string; nivel: NivelAcesso }[];
} {
  const porChave = new Map<string, Operacao>();
  const guardas: { prefixo: string; nivel: NivelAcesso }[] = [];
  for (const r of app.routes) {
    if (r.method === 'ALL') {
      const nivel = acessoDe(r.handler);
      if (nivel && r.path.endsWith('/*')) guardas.push({ prefixo: r.path.slice(0, -1), nivel });
      continue;
    }
    const metodo = r.method.toLowerCase() as Operacao['metodo'];
    if (!METODOS_HTTP.includes(metodo)) continue;
    const chave = `${r.method} ${r.path.startsWith(PREFIXO) ? r.path.slice(PREFIXO.length) : r.path}`;
    const existente = porChave.get(chave);
    if (existente) existente.handlers.push(r.handler);
    else
      porChave.set(chave, {
        metodo,
        caminho: r.path.replace(/:([A-Za-z0-9_]+)/g, '{$1}'),
        chave,
        handlers: [r.handler],
      });
  }
  return { operacoes: [...porChave.values()], guardas };
}

export function gerarOpenApi(app: AppComRotas): Json {
  const { operacoes, guardas } = operacoesDoApp(app);

  const semCatalogo = operacoes.filter((o) => !(o.chave in CATALOGO)).map((o) => o.chave);
  const registradas = new Set(operacoes.map((o) => o.chave));
  const orfas = Object.keys(CATALOGO).filter((k) => !registradas.has(k));
  if (semCatalogo.length > 0 || orfas.length > 0) {
    throw new Error(
      `Catálogo OpenAPI fora de sincronia com as rotas.\n  Rotas sem entrada: ${semCatalogo.join(', ') || '-'}\n  Entradas sem rota: ${orfas.join(', ') || '-'}`,
    );
  }

  const paths: Record<string, Record<string, Json>> = {};
  const idsUsados = new Set<string>();

  for (const op of operacoes) {
    const catalogo: EntradaCatalogo = CATALOGO[op.chave] as EntradaCatalogo;
    const nivel =
      op.handlers.map(acessoDe).find((n) => n !== undefined) ??
      guardas.find((g) => op.caminho.startsWith(g.prefixo))?.nivel;

    const parametros: Parametro[] = [];
    let corpo: Json | undefined;
    const doCaminho = new Set<string>();
    for (const h of op.handlers) {
      const v = validacaoDe(h);
      if (!v) continue;
      if (v.alvo === 'json') {
        corpo = {
          required: true,
          content: { 'application/json': { schema: jsonSchemaDeEntrada(v.schema) } },
        };
      } else if (v.alvo === 'query') {
        parametros.push(...parametrosDaQuery(v.schema));
      } else {
        const js = jsonSchemaDeEntrada(v.schema);
        for (const nome of Object.keys(ehObjeto(js) ? (js.properties ?? {}) : {})) {
          doCaminho.add(nome);
          parametros.push({ name: nome, in: 'path', required: true, schema: tipoDeParametroDeCaminho(nome) });
        }
      }
    }
    // `:param` sem validador próprio ainda é parâmetro de caminho (toda rota com `{x}` precisa declarar).
    for (const [, nome] of op.caminho.matchAll(/\{([A-Za-z0-9_]+)\}/g)) {
      if (nome && !doCaminho.has(nome)) {
        parametros.push({ name: nome, in: 'path', required: true, schema: tipoDeParametroDeCaminho(nome) });
      }
    }
    if (catalogo.idempotente) {
      parametros.push({
        name: 'Idempotency-Key',
        in: 'header',
        required: false,
        schema: { type: 'string' },
        description:
          'Chave opcional de idempotência: repetir a mesma chave devolve o resultado anterior (cabeçalho `Idempotency-Replayed: true`) em vez de criar de novo.',
      });
    }
    if (catalogo.multipart) corpo = corpoMultipart(catalogo.multipart);

    const status = catalogo.status ?? 200;
    const respostas: Record<string, Json> = {
      [String(status)]: { description: status === 204 ? 'Sem conteúdo.' : 'Sucesso.' },
    };
    if (corpo)
      respostas['400'] = resposta('Dados inválidos (`ENTRADA_INVALIDA` e códigos de regra de entrada).');
    if (nivel) respostas['401'] = resposta('Sem sessão válida (`NAO_AUTENTICADO`, `SESSAO_INVALIDA`).');
    if (nivel === 'admin')
      respostas['403'] = resposta(
        'O papel não tem a permissão da rota, ou não pode agir sobre a conta (`ACESSO_NEGADO`, RN-PAP).',
      );
    if (nivel === 'token')
      respostas['403'] = resposta(
        'O token não tem o escopo da rota (`ESCOPO_INSUFICIENTE`) ou o plano da conta não inclui o acesso por token (`FUNCIONALIDADE_NAO_INCLUIDA`).',
      );
    if (op.caminho.includes('{'))
      respostas['404'] = resposta('Não existe ou pertence a outro usuário (`RECURSO_NAO_ENCONTRADO`).');
    respostas.default = resposta('Erro de negócio ou de infraestrutura, sempre em Problem Details.');

    const primeiro = op.caminho.replace(PREFIXO, '').split('/').filter(Boolean)[0] ?? '';
    const operationId = idDaOperacao(op.metodo, op.caminho);
    if (idsUsados.has(operationId)) throw new Error(`operationId repetido: ${operationId}`);
    idsUsados.add(operationId);

    const operacao: Json = {
      operationId,
      tags: [TAGS[primeiro] ?? 'Outros'],
      summary: catalogo.resumo,
      ...(catalogo.descricao ? { description: catalogo.descricao } : {}),
      ...(parametros.length > 0 ? { parameters: parametros } : {}),
      ...(corpo ? { requestBody: corpo } : {}),
      security: nivel ? [{ bearer: [] }] : [],
      responses: respostas,
    };
    const doCaminhoAtual = paths[op.caminho] ?? {};
    doCaminhoAtual[op.metodo] = operacao;
    paths[op.caminho] = doCaminhoAtual;
  }

  const caminhosOrdenados = Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b)));
  return {
    openapi: '3.1.0',
    info: {
      title: 'Extrato API',
      version: `${VERSAO_CONTRATO}.0.0`,
      description: DESCRICAO_DA_API,
      license: { name: 'MIT', identifier: 'MIT' },
    },
    tags: ORDEM_DAS_TAGS.map((name) => ({ name })),
    paths: caminhosOrdenados,
    components: {
      securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
      schemas: {
        Problema: {
          type: 'object',
          description: 'Problem Details (RFC 7807/9457). O `code` é estável e pode ser usado por clientes.',
          required: ['type', 'title', 'status', 'code', 'detail'],
          properties: {
            type: { type: 'string', example: 'about:blank' },
            title: { type: 'string' },
            status: { type: 'integer' },
            code: { type: 'string', enum: Object.values(CODIGOS) },
            detail: { type: 'string' },
            request_id: { type: 'string', description: 'Identificador para achar a requisição nos logs.' },
          },
          additionalProperties: true,
        },
      },
    },
  };
}
