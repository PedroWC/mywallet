import type { ContratacaoDto, PagamentoEmConferenciaDto } from '@extrato/shared';
import { contratarSchema } from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import type { ContextoExecucao } from '../../../application/contexto';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { validar } from '../../../infra/http/validacao';
import { ErroDeNegocio, type Result } from '../../../shared-kernel';
import { contextoDaRequisicao, responderResultado } from '../../identity/http/contexto-http';
import type { Contratacao, EntradaContratar } from '../application/contratar';
import { TIPOS_DE_EVENTO } from '../application/sincronizar-gateway';
import { assinaturaValida, ID_DO_RECURSO } from '../infra/assinatura-webhook';

type Caso<E, S> = { rodar(entrada: E, ctx: ContextoExecucao): Promise<Result<S>> };

export type DepsRotasAssinatura = {
  autenticado: MiddlewareHandler;
  limiteContratar: MiddlewareHandler;
  limiteConferir: MiddlewareHandler;
  limiteWebhook: MiddlewareHandler;
  contratar: Caso<EntradaContratar, Contratacao>;
  conferir: Caso<undefined, { aguardando: boolean }>;
  cancelar: Caso<undefined, void>;
  desistir: Caso<undefined, void>;
  /** `null` = sem gateway configurado: todo aviso é recusado. */
  segredoDoWebhook: string | null;
  receberAviso: (d: { tipo: string; recursoId: string; requisicaoId: string }) => Promise<void>;
};

const MAXIMO_REQUISICAO_ID = 100;

export function rotasAssinatura(v1: RotasV1, d: DepsRotasAssinatura): void {
  v1.post(
    '/eu/assinatura/contratar',
    d.autenticado,
    d.limiteContratar,
    validar('json', contratarSchema, ganchoValidacao),
    async (c) => {
      const r = await d.contratar.rodar(c.req.valid('json'), contextoDaRequisicao(c));
      return responderResultado(c, r, (x) =>
        c.json({
          meio: x.meio,
          link: x.link,
          expiraEm: x.expiraEm.toISOString(),
        } satisfies ContratacaoDto),
      );
    },
  );
  v1.post('/eu/assinatura/conferir', d.autenticado, d.limiteConferir, async (c) => {
    const r = await d.conferir.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (x) => c.json(x satisfies PagamentoEmConferenciaDto));
  });
  for (const [caminho, caso] of [
    ['/eu/assinatura/cancelar', d.cancelar],
    ['/eu/assinatura/desistir', d.desistir],
  ] as const) {
    v1.post(caminho, d.autenticado, async (c) => {
      const r = await caso.rodar(undefined, contextoDaRequisicao(c));
      return responderResultado(c, r, () => c.body(null, 204));
    });
  }

  /**
   * RN-COB-04: o corpo não é assinado e por isso nem é lido. O id vem da URL, que entra na assinatura; o tipo só
   * escolhe qual consulta fazer. Responde logo: o gateway reenvia o que demora.
   */
  v1.post('/webhooks/mercado-pago', d.limiteWebhook, async (c) => {
    const recursoId = c.req.query('data.id') ?? '';
    const requisicaoId = c.req.header('x-request-id');
    const valida =
      d.segredoDoWebhook !== null &&
      ID_DO_RECURSO.test(recursoId) &&
      (requisicaoId?.length ?? 0) <= MAXIMO_REQUISICAO_ID &&
      assinaturaValida({
        segredo: d.segredoDoWebhook,
        assinatura: c.req.header('x-signature'),
        requisicaoId,
        recursoId,
      });
    if (!valida) {
      c.get('logger')?.warn('aviso de pagamento com assinatura inválida');
      return responderProblema(
        c,
        new ErroDeNegocio('NAO_AUTENTICADO', 'ASSINATURA_INVALIDA', 'Assinatura inválida.'),
      );
    }
    const tipo = TIPOS_DE_EVENTO.find((t) => t === c.req.query('type'));
    if (tipo) await d.receberAviso({ tipo, recursoId, requisicaoId: requisicaoId as string });
    return c.body(null, 200);
  });
}
