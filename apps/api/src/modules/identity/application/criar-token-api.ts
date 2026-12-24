import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { exigirAutenticado } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { falha, ok, type Result } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import {
  type EscopoTokenApi,
  expiracaoDoTokenApi,
  montarTokenApi,
  prefixoDeExibicao,
  type TokenApi,
} from '../domain/token-api';
import { CasoDeUsoIdentity } from './deps';

export type EntradaCriarTokenApi = {
  nome: string;
  validadeDias: number;
  escopos: readonly EscopoTokenApi[];
};
/** `claro` só existe aqui: o banco guarda o hash e a API o devolve uma única vez. */
export type SaidaCriarTokenApi = { token: TokenApi; claro: string };

/** CA-01, CA-15, CA-16. Gerir tokens exige sessão de pessoa (o `autenticado` JWT recusa `ext_`, CA-03). */
export class CriarTokenApi<Cx> extends CasoDeUsoIdentity<EntradaCriarTokenApi, SaidaCriarTokenApi, Cx> {
  protected override autorizar(_entrada: EntradaCriarTokenApi, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    entrada: EntradaCriarTokenApi,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<SaidaCriarTokenApi>> {
    if (ctx.usuarioId === null) return falha(sessaoInvalida());
    const agora = this.deps.relogio.agora();
    const expiraEm = expiracaoDoTokenApi(agora, entrada.validadeDias);
    if (!expiraEm.ok) return expiraEm;

    const incluido = await this.deps.guarda.garantirFuncionalidade(cx, ctx.usuarioId, 'tokenApi');
    if (!incluido.ok) return incluido;
    // ADR-18: quantos tokens existem (o uso de cada um segue o limite de taxa, ADR-15).
    const cota = await this.deps.guarda.garantir(cx, ctx.usuarioId, 'tokensApi', 1);
    if (!cota.ok) return cota;

    const claro = montarTokenApi(this.deps.tokens.gerar().claro);
    const token = await this.deps.repos(cx).tokensApi.criar({
      usuarioId: ctx.usuarioId,
      nome: entrada.nome,
      prefixo: prefixoDeExibicao(claro),
      tokenHash: this.deps.tokens.hash(claro),
      escopos: entrada.escopos,
      expiraEm: expiraEm.valor,
    });
    // Sem o nome (texto livre) nem o token no registro: só quem, o quê e quando.
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.TOKEN_API_CRIADO,
      atorId: ctx.usuarioId,
      alvoId: ctx.usuarioId,
      entidade: 'token_api',
      entidadeId: token.id,
      detalhe: { escopos: [...entrada.escopos] },
    });
    return ok({ token, claro });
  }
}
