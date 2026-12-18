import { erroClienteSchema } from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { RotasV1 } from '../../../infra/http/app';
import { responderProblemaHttp } from '../../../infra/http/problema';
import { descreverCorpo } from '../../../infra/http/validacao';
import type { RegistrarErroCliente } from '../application/registrar-erro-cliente';

/** Corpo máximo de um reporte (M-14). Acima disso, 413: o cliente já envia truncado e abaixo disto. */
export const TAMANHO_MAXIMO_REPORTE = 8 * 1024;

export type DepsRotasTelemetria = {
  /** Limite de taxa por IP, com balde próprio (não divide cota com login nem com as rotas públicas). */
  limite: MiddlewareHandler;
  registrar: Pick<RegistrarErroCliente, 'rodar'>;
};

export function rotasTelemetria(v1: RotasV1, d: DepsRotasTelemetria): void {
  v1.post(
    '/erros-cliente',
    d.limite,
    bodyLimit({ maxSize: TAMANHO_MAXIMO_REPORTE, onError: (c) => responderProblemaHttp(c, 413) }),
    descreverCorpo(erroClienteSchema),
    async (c) => {
      // Lido à mão: reporte malformado vira 204 + aviso (nunca 400), para o cliente não reenviar para sempre
      // algo que jamais será aceito. O aviso não leva o conteúdo recebido (pode conter dado do usuário).
      let bruto: unknown;
      try {
        bruto = await c.req.json();
      } catch {
        bruto = undefined;
      }
      const lido = erroClienteSchema.safeParse(bruto);
      if (!lido.success) {
        c.get('logger').warn(
          { campos: lido.error.issues.map((i) => i.path.join('.') || '(corpo)') },
          'reporte de erro do cliente descartado',
        );
        return c.body(null, 204);
      }
      try {
        await d.registrar.rodar(lido.data, c.req.header('user-agent') ?? null);
      } catch (erro) {
        c.get('logger').error({ err: erro }, 'falha ao gravar reporte de erro do cliente');
        return responderProblemaHttp(c, 503);
      }
      return c.body(null, 204);
    },
  );
}
