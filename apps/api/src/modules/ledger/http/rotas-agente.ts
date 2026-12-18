import { lancamentoEntradaSchema } from '@extrato/shared';
import type { ContextoExecucao } from '../../../application/contexto';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import type { AutenticadoPorToken } from '../../../infra/http/token-api';
import { validar } from '../../../infra/http/validacao';
import type { Result } from '../../../shared-kernel';
import { type ContextoHttp, contextoDaRequisicao } from '../../identity/http/contexto-http';
import type { EntradaCriarLancamento, SaidaCriarLancamento } from '../application/criar-lancamento';
import type { CadastrosParaAgente } from '../application/listar-cadastros-agente';
import { erroParaHttp, paraLancamentoDto } from './mapeadores';

type Caso<E, S> = { rodar(entrada: E, ctx: ContextoExecucao): Promise<Result<S>> };

export type DepsRotasAgente = {
  autenticadoPorToken: AutenticadoPorToken;
  criar: Caso<EntradaCriarLancamento, SaidaCriarLancamento>;
  cadastros: Caso<Record<string, never>, CadastrosParaAgente>;
};

function responder<T>(c: ContextoHttp, r: Result<T>, sucesso: (v: T) => Response): Response {
  return r.ok ? sucesso(r.valor) : responderProblema(c, erroParaHttp(r.erro));
}

/**
 * Rotas para um agente externo (LLM) usar com token de API. Conjunto fechado: criar lançamento e
 * ler cadastros. O token não vale em nenhuma outra rota (CA-07). O escopo é conferido antes da
 * validação do corpo, para um token sem permissão nem saber o que a rota aceita.
 */
export function rotasAgente(v1: RotasV1, d: DepsRotasAgente): void {
  v1.post(
    '/agente/lancamentos',
    d.autenticadoPorToken('lancamentos:criar'),
    validar('json', lancamentoEntradaSchema, ganchoValidacao),
    async (c) => {
      const r = await d.criar.rodar(
        {
          dados: c.req.valid('json'),
          chaveIdempotencia: c.req.header('Idempotency-Key') ?? null,
          origem: 'AGENTE',
        },
        contextoDaRequisicao(c),
      );
      return responder(c, r, ({ lancamento, repetido }) => {
        if (repetido) c.header('Idempotency-Replayed', 'true');
        return c.json(paraLancamentoDto(lancamento), 201);
      });
    },
  );

  v1.get('/agente/cadastros', d.autenticadoPorToken('cadastros:ler'), async (c) => {
    const r = await d.cadastros.rodar({}, contextoDaRequisicao(c));
    return responder(c, r, (v) => c.json(v));
  });
}
