import {
  classificarLancamentoSchema,
  edicaoEmLoteSchema,
  estatisticasVeiculoQuerySchema,
  excluirLancamentoQuerySchema,
  exportarMesQuerySchema,
  filtroLancamentosSchema,
  idDeTextoSchema,
  lancamentoAtualizacaoSchema,
  lancamentoEntradaSchema,
  moverCompetenciaSchema,
  sugestoesQuerySchema,
} from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { ContextoExecucao } from '../../../application/contexto';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import { naoEncontrado, type Result } from '../../../shared-kernel';
import { type ContextoHttp, contextoDaRequisicao } from '../../identity/http/contexto-http';
import type { EntradaAtualizarLancamento } from '../application/atualizar-lancamento';
import type {
  EntradaEstatisticasVeiculo,
  SaidaEstatisticasVeiculo,
} from '../application/consultar-estatisticas-veiculo';
import type { PadroesLancamento } from '../application/consultar-padroes';
import type { EntradaCriarLancamento, SaidaCriarLancamento } from '../application/criar-lancamento';
import type { LancamentoDetalhado } from '../application/deps';
import type { EntradaEditarEmLote } from '../application/editar-em-lote';
import type { EntradaExcluirLancamento } from '../application/excluir-lancamento';
import type { EntradaListarLancamentos, SaidaListarLancamentos } from '../application/listar-lancamentos';
import type { EntradaMoverCompetencia } from '../application/mover-competencia';
import type { SugestaoEstabelecimento } from '../domain/repositorios';
import { montarCsvMes } from './csv-mes';
import {
  erroParaHttp,
  paraEstatisticasDto,
  paraLancamentoDto,
  paraPadroesDto,
  paraSugestaoDto,
} from './mapeadores';

type Caso<E, S> = { rodar(entrada: E, ctx: ContextoExecucao): Promise<Result<S>> };

export type DepsRotasLedger = {
  autenticado: MiddlewareHandler;
  criar: Caso<EntradaCriarLancamento, SaidaCriarLancamento>;
  atualizar: Caso<EntradaAtualizarLancamento, LancamentoDetalhado>;
  excluir: Caso<EntradaExcluirLancamento, void>;
  restaurar: Caso<{ id: number }, LancamentoDetalhado>;
  consultar: Caso<{ id: number }, LancamentoDetalhado>;
  listar: Caso<EntradaListarLancamentos, SaidaListarLancamentos>;
  sugerir: Caso<{ prefixo: string }, SugestaoEstabelecimento[]>;
  padroes: Caso<Record<string, never>, PadroesLancamento>;
  classificar: Caso<{ id: number; categoriaId: number }, LancamentoDetalhado>;
  moverCompetencia: Caso<EntradaMoverCompetencia, LancamentoDetalhado>;
  exportar: Caso<{ competencia: string }, LancamentoDetalhado[]>;
  editarEmLote: Caso<EntradaEditarEmLote, { atualizados: number }>;
  estatisticasVeiculo: Caso<EntradaEstatisticasVeiculo, SaidaEstatisticasVeiculo>;
};

/** `:id` malformado responde o mesmo 404 do inexistente (RN-ISO-03). */
const idValido = validar('param', z.object({ id: idDeTextoSchema }), (r, c) =>
  r.success ? undefined : responderProblema(c, naoEncontrado()),
);

function responder<T>(c: ContextoHttp, r: Result<T>, sucesso: (v: T) => Response): Response {
  return r.ok ? sucesso(r.valor) : responderProblema(c, erroParaHttp(r.erro));
}

export function rotasLedger(v1: RotasV1, d: DepsRotasLedger): void {
  const { autenticado } = d;

  // Funcionalidade 8, F3: estatísticas por período de um veículo do usuário (RN-VEI-05..07).
  v1.get(
    '/veiculos/:id/estatisticas',
    autenticado,
    idValido,
    validar('query', estatisticasVeiculoQuerySchema, ganchoValidacao),
    async (c) => {
      const r = await d.estatisticasVeiculo.rodar(
        { veiculoId: c.req.valid('param').id, ...c.req.valid('query') },
        contextoDaRequisicao(c),
      );
      return responder(c, r, (v) => c.json(paraEstatisticasDto(v)));
    },
  );

  v1.post(
    '/lancamentos',
    autenticado,
    validar('json', lancamentoEntradaSchema, ganchoValidacao),
    async (c) => {
      const r = await d.criar.rodar(
        { dados: c.req.valid('json'), chaveIdempotencia: c.req.header('Idempotency-Key') ?? null },
        contextoDaRequisicao(c),
      );
      return responder(c, r, ({ lancamento, repetido }) => {
        if (repetido) c.header('Idempotency-Replayed', 'true');
        return c.json(paraLancamentoDto(lancamento), 201);
      });
    },
  );

  v1.get(
    '/lancamentos',
    autenticado,
    validar('query', filtroLancamentosSchema, ganchoValidacao),
    async (c) => {
      const { pagina, tamanho, semCategoria, ...resto } = c.req.valid('query');
      const filtro = { ...resto, ...(semCategoria ? { semCategoria: true } : {}) };
      const r = await d.listar.rodar({ filtro, pagina, tamanho }, contextoDaRequisicao(c));
      return responder(c, r, (p) =>
        c.json({
          itens: p.itens.map((l) => paraLancamentoDto(l)),
          pagina,
          tamanho,
          total: p.total,
          totais: { saidas: p.saidas, entradas: p.entradas, liquido: p.saidas - p.entradas },
        }),
      );
    },
  );

  // Antes de `/:id`.
  v1.get(
    '/lancamentos/sugestoes',
    autenticado,
    validar('query', sugestoesQuerySchema, ganchoValidacao),
    async (c) => {
      const r = await d.sugerir.rodar(c.req.valid('query'), contextoDaRequisicao(c));
      return responder(c, r, (itens) => c.json({ itens: itens.map(paraSugestaoDto) }));
    },
  );

  // RF-REL-02. Antes de `/:id`.
  v1.get(
    '/lancamentos/exportar',
    autenticado,
    validar('query', exportarMesQuerySchema, ganchoValidacao),
    async (c) => {
      const { competencia } = c.req.valid('query');
      const r = await d.exportar.rodar({ competencia }, contextoDaRequisicao(c));
      return responder(
        c,
        r,
        (itens) =>
          new Response(montarCsvMes(itens), {
            status: 200,
            headers: {
              'Content-Type': 'text/csv; charset=utf-8',
              'Content-Disposition': `attachment; filename="lancamentos-${competencia}.csv"`,
              'Cache-Control': 'no-store',
            },
          }),
      );
    },
  );

  v1.get('/lancamentos/padroes', autenticado, async (c) => {
    const r = await d.padroes.rodar({}, contextoDaRequisicao(c));
    return responder(c, r, (p) => c.json(paraPadroesDto(p)));
  });

  // RF-LAN-11. Antes de `/:id`.
  v1.put(
    '/lancamentos/lote',
    autenticado,
    validar('json', edicaoEmLoteSchema, ganchoValidacao),
    async (c) => {
      const r = await d.editarEmLote.rodar(c.req.valid('json'), contextoDaRequisicao(c));
      return responder(c, r, (v) => c.json(v));
    },
  );

  v1.get('/lancamentos/:id', autenticado, idValido, async (c) => {
    const r = await d.consultar.rodar({ id: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responder(c, r, (l) => c.json(paraLancamentoDto(l)));
  });

  v1.put(
    '/lancamentos/:id',
    autenticado,
    idValido,
    validar('json', lancamentoAtualizacaoSchema, ganchoValidacao),
    async (c) => {
      const r = await d.atualizar.rodar(
        { id: c.req.valid('param').id, dados: c.req.valid('json') },
        contextoDaRequisicao(c),
      );
      return responder(c, r, (l) => c.json(paraLancamentoDto(l)));
    },
  );

  v1.put(
    '/lancamentos/:id/categoria',
    autenticado,
    idValido,
    validar('json', classificarLancamentoSchema, ganchoValidacao),
    async (c) => {
      const r = await d.classificar.rodar(
        { id: c.req.valid('param').id, categoriaId: c.req.valid('json').categoriaId },
        contextoDaRequisicao(c),
      );
      return responder(c, r, (l) => c.json(paraLancamentoDto(l)));
    },
  );

  // HU-21 #2: "Mover para a próxima fatura".
  v1.put(
    '/lancamentos/:id/competencia',
    autenticado,
    idValido,
    validar('json', moverCompetenciaSchema, ganchoValidacao),
    async (c) => {
      const r = await d.moverCompetencia.rodar(
        { id: c.req.valid('param').id, ...c.req.valid('json') },
        contextoDaRequisicao(c),
      );
      return responder(c, r, (l) => c.json(paraLancamentoDto(l)));
    },
  );

  v1.delete(
    '/lancamentos/:id',
    autenticado,
    idValido,
    validar('query', excluirLancamentoQuerySchema, ganchoValidacao),
    async (c) => {
      const r = await d.excluir.rodar(
        { id: c.req.valid('param').id, confirmarConferido: c.req.valid('query').confirmarConferido },
        contextoDaRequisicao(c),
      );
      return responder(c, r, () => c.body(null, 204));
    },
  );

  // HU-11 #5, RN-LAN-13: desfaz a exclusão. Só com sessão; não existe para o token de agente.
  v1.post('/lancamentos/:id/restaurar', autenticado, idValido, async (c) => {
    const r = await d.restaurar.rodar({ id: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responder(c, r, (l) => c.json(paraLancamentoDto(l)));
  });
}
