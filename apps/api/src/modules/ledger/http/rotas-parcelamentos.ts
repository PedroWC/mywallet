import {
  idDeTextoSchema,
  type ProjecaoDto,
  parcelamentoAtualizacaoSchema,
  parcelamentoEntradaSchema,
  projecaoQuerySchema,
} from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';
import type { ContextoExecucao } from '../../../application/contexto';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import { naoEncontrado, type Result } from '../../../shared-kernel';
import { contextoDaRequisicao, responderResultado } from '../../identity/http/contexto-http';
import type { EntradaAtualizarParcelamento } from '../application/atualizar-parcelamento';
import type { DetalheParcelamento } from '../application/consultar-parcelamento';
import type { EntradaCriarParcelamento, SaidaCriarParcelamento } from '../application/criar-parcelamento';
import type { ParcelasPorCompetencia } from '../application/parcelas-a-vencer';
import type { PlanoParcelamento } from '../application/previa-parcelamento';
import type { ParcelamentoVisao } from '../domain/parcelamento';
import type { MesProjetado } from '../domain/projecao';
import {
  paraAVencerDto,
  paraParcelamentoDetalheDto,
  paraParcelamentoDto,
  paraPreviaParcelamentoDto,
} from './mapeadores';

type Caso<E, S> = { rodar(entrada: E, ctx: ContextoExecucao): Promise<Result<S>> };
type Entrada = z.output<typeof parcelamentoEntradaSchema>;

export type DepsRotasParcelamentos = {
  autenticado: MiddlewareHandler;
  previa: Caso<Entrada, PlanoParcelamento>;
  criar: Caso<EntradaCriarParcelamento, SaidaCriarParcelamento>;
  listar: Caso<Record<string, never>, ParcelamentoVisao[]>;
  aVencer: Caso<Record<string, never>, ParcelasPorCompetencia>;
  projecao: Caso<{ meses: number }, MesProjetado[]>;
  consultar: Caso<{ id: number }, DetalheParcelamento>;
  atualizar: Caso<EntradaAtualizarParcelamento, DetalheParcelamento>;
  cancelar: Caso<{ id: number }, DetalheParcelamento>;
};

/** `:id` malformado responde o mesmo 404 do inexistente (RN-ISO-03). */
const idValido = validar('param', z.object({ id: idDeTextoSchema }), (r, c) =>
  r.success ? undefined : responderProblema(c, naoEncontrado()),
);

/** HU-15, UC-08. `/a-vencer` e `/previa` vêm antes de `/:id`. */
export function rotasParcelamentos(v1: RotasV1, d: DepsRotasParcelamentos): void {
  const { autenticado } = d;

  v1.get('/parcelamentos', autenticado, async (c) => {
    const r = await d.listar.rodar({}, contextoDaRequisicao(c));
    return responderResultado(c, r, (itens) => c.json({ itens: itens.map(paraParcelamentoDto) }));
  });

  v1.get('/projecao', autenticado, validar('query', projecaoQuerySchema, ganchoValidacao), async (c) => {
    const r = await d.projecao.rodar(c.req.valid('query'), contextoDaRequisicao(c));
    return responderResultado(c, r, (meses) => c.json({ meses, estimativa: true } satisfies ProjecaoDto));
  });

  v1.get('/parcelamentos/a-vencer', autenticado, async (c) => {
    const r = await d.aVencer.rodar({}, contextoDaRequisicao(c));
    return responderResultado(c, r, (itens) => c.json(paraAVencerDto(itens)));
  });

  v1.post(
    '/parcelamentos/previa',
    autenticado,
    validar('json', parcelamentoEntradaSchema, ganchoValidacao),
    async (c) => {
      const r = await d.previa.rodar(c.req.valid('json'), contextoDaRequisicao(c));
      return responderResultado(c, r, (p) => c.json(paraPreviaParcelamentoDto(p)));
    },
  );

  v1.post(
    '/parcelamentos',
    autenticado,
    validar('json', parcelamentoEntradaSchema, ganchoValidacao),
    async (c) => {
      const r = await d.criar.rodar(
        { dados: c.req.valid('json'), chaveIdempotencia: c.req.header('Idempotency-Key') ?? null },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, ({ detalhe, repetido }) => {
        if (repetido) c.header('Idempotency-Replayed', 'true');
        return c.json(paraParcelamentoDetalheDto(detalhe), 201);
      });
    },
  );

  v1.get('/parcelamentos/:id', autenticado, idValido, async (c) => {
    const r = await d.consultar.rodar({ id: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responderResultado(c, r, (v) => c.json(paraParcelamentoDetalheDto(v)));
  });

  v1.put(
    '/parcelamentos/:id',
    autenticado,
    idValido,
    validar('json', parcelamentoAtualizacaoSchema, ganchoValidacao),
    async (c) => {
      const r = await d.atualizar.rodar(
        { id: c.req.valid('param').id, dados: c.req.valid('json') },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, (v) => c.json(paraParcelamentoDetalheDto(v)));
    },
  );

  v1.post('/parcelamentos/:id/cancelar', autenticado, idValido, async (c) => {
    const r = await d.cancelar.rodar({ id: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responderResultado(c, r, (v) => c.json(paraParcelamentoDetalheDto(v)));
  });
}
