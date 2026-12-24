import {
  categoriaEntradaSchema,
  idDeTextoSchema,
  listarCadastrosQuerySchema,
  meioPagamentoEntradaSchema,
  preferenciasSchema,
  responsavelEntradaSchema,
  veiculoEntradaSchema,
} from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { ContextoExecucao } from '../../../application/contexto';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import { naoEncontrado, type Result } from '../../../shared-kernel';
import { contextoDaRequisicao, responderResultado } from '../../identity/http/contexto-http';
import type { DadosCategoria, DadosMeio, DadosResponsavel, DadosVeiculo } from '../domain';
import type { Categoria } from '../domain/categoria';
import type { MeioPagamento } from '../domain/meio-pagamento';
import type { EntradaPreferencias, Preferencias } from '../domain/parametros';
import type { Responsavel } from '../domain/responsavel';
import type { Veiculo } from '../domain/veiculo';
import {
  paraCategoriaDto,
  paraMeioDto,
  paraPreferenciasDto,
  paraResponsavelDto,
  paraVeiculoDto,
} from './mapeadores';

type Caso<E, S> = { rodar(entrada: E, ctx: ContextoExecucao): Promise<Result<S>> };

type CasosRecurso<Dados, Dominio> = {
  listar: Caso<{ incluirInativos: boolean }, Dominio[]>;
  criar: Caso<{ dados: Dados }, Dominio>;
  atualizar: Caso<{ id: number; dados: Dados }, Dominio>;
  alterarAtivo: Caso<{ id: number; ativo: boolean }, Dominio>;
  excluir: Caso<{ id: number }, void>;
};

export type DepsRotasRegistry = {
  autenticado: MiddlewareHandler;
  meios: CasosRecurso<DadosMeio, MeioPagamento>;
  responsaveis: CasosRecurso<Pick<DadosResponsavel, 'nome'>, Responsavel>;
  categorias: CasosRecurso<DadosCategoria, Categoria>;
  veiculos: CasosRecurso<DadosVeiculo, Veiculo>;
  consultarPreferencias: Caso<Record<string, never>, Preferencias>;
  atualizarPreferencias: Caso<{ preferencias: EntradaPreferencias }, Preferencias>;
  /** Sem envio de e-mail não há lembrete, e a tela mostra o motivo (RN-LEM-01). */
  temSmtp: () => boolean;
};

/** `:id` malformado responde o mesmo 404 do inexistente (RN-ISO-03). */
const idValido = validar('param', z.object({ id: idDeTextoSchema }), (r, c) =>
  r.success ? undefined : responderProblema(c, naoEncontrado()),
);
const queryLista = validar('query', listarCadastrosQuerySchema, ganchoValidacao);

function montarRecurso<Dados, Dominio>(
  v1: RotasV1,
  autenticado: MiddlewareHandler,
  caminho: string,
  esquema: z.ZodType<Dados, unknown>,
  paraDto: (d: Dominio) => unknown,
  casos: CasosRecurso<Dados, Dominio>,
): void {
  const corpo = validar('json', esquema, ganchoValidacao);

  v1.get(caminho, autenticado, queryLista, async (c) => {
    const r = await casos.listar.rodar(c.req.valid('query'), contextoDaRequisicao(c));
    return responderResultado(c, r, (itens) => c.json({ itens: itens.map(paraDto) }));
  });
  v1.post(caminho, autenticado, corpo, async (c) => {
    const r = await casos.criar.rodar({ dados: c.req.valid('json') as Dados }, contextoDaRequisicao(c));
    return responderResultado(c, r, (v) => c.json(paraDto(v), 201));
  });
  v1.put(`${caminho}/:id`, autenticado, idValido, corpo, async (c) => {
    const r = await casos.atualizar.rodar(
      { id: c.req.valid('param').id, dados: c.req.valid('json') as Dados },
      contextoDaRequisicao(c),
    );
    return responderResultado(c, r, (v) => c.json(paraDto(v)));
  });
  for (const [acao, ativo] of [
    ['inativar', false],
    ['reativar', true],
  ] as const) {
    v1.post(`${caminho}/:id/${acao}`, autenticado, idValido, async (c) => {
      const r = await casos.alterarAtivo.rodar(
        { id: c.req.valid('param').id, ativo },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, (v) => c.json(paraDto(v)));
    });
  }
  v1.delete(`${caminho}/:id`, autenticado, idValido, async (c) => {
    const r = await casos.excluir.rodar({ id: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responderResultado(c, r, () => c.body(null, 204));
  });
}

export function rotasRegistry(v1: RotasV1, d: DepsRotasRegistry): void {
  const { autenticado } = d;
  montarRecurso(v1, autenticado, '/meios-pagamento', meioPagamentoEntradaSchema, paraMeioDto, d.meios);
  montarRecurso(
    v1,
    autenticado,
    '/responsaveis',
    responsavelEntradaSchema,
    paraResponsavelDto,
    d.responsaveis,
  );
  montarRecurso(v1, autenticado, '/categorias', categoriaEntradaSchema, paraCategoriaDto, d.categorias);
  montarRecurso(v1, autenticado, '/veiculos', veiculoEntradaSchema, paraVeiculoDto, d.veiculos);

  v1.get('/preferencias', autenticado, async (c) => {
    const r = await d.consultarPreferencias.rodar({}, contextoDaRequisicao(c));
    return responderResultado(c, r, (p) => c.json(paraPreferenciasDto(p, d.temSmtp())));
  });
  v1.put('/preferencias', autenticado, validar('json', preferenciasSchema, ganchoValidacao), async (c) => {
    const r = await d.atualizarPreferencias.rodar(
      { preferencias: c.req.valid('json') },
      contextoDaRequisicao(c),
    );
    return responderResultado(c, r, (p) => c.json(paraPreferenciasDto(p, d.temSmtp())));
  });
}
