import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { permitirAnonimo } from '../../../application/autorizacao';
import type { ContextoExecucao } from '../../../application/contexto';
import { ok, type Result } from '../../../shared-kernel';
import { sessaoInvalida } from '../domain/erros';
import type { RefreshToken } from '../domain/repositorios';
import { CasoDeUsoIdentity } from './deps';
import {
  type Desfecho,
  emitirSessao,
  JANELA_REUSO_REFRESH_MS,
  recusado,
  type SessaoEmitida,
  sucesso,
} from './sessao';

type Entrada = { refreshToken: string; userAgent: string | null };

/** Consumido há menos que a janela de tolerância e não revogado: retentativa legítima (RN-USR-11). */
const emRetentativa = (rt: RefreshToken, agora: Date): boolean =>
  rt.usadoEm !== null && rt.revogadoEm === null && decorridoEm(rt.usadoEm, agora) < JANELA_REUSO_REFRESH_MS;

/** Desvio de relógio entre instâncias não pode produzir intervalo negativo e estender a janela. */
function decorridoEm(usadoEm: Date, agora: Date): number {
  const ms = agora.getTime() - usadoEm.getTime();
  return ms < 0 ? Number.POSITIVE_INFINITY : ms;
}

/** Rotação do refresh token; reuso fora da janela de tolerância revoga a família (RN-USR-11). */
export class RenovarSessao<Cx> extends CasoDeUsoIdentity<Entrada, Desfecho<SessaoEmitida>, Cx> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }

  protected override async executar(
    entrada: Entrada,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<Desfecho<SessaoEmitida>>> {
    const repos = this.deps.repos(cx);
    const agora = this.deps.relogio.agora();
    const rt = await repos.refreshTokens.buscarPorHash(this.deps.tokens.hash(entrada.refreshToken));
    if (!rt || rt.revogadoEm !== null) return ok(recusado(sessaoInvalida()));

    if (rt.usadoEm !== null && !emRetentativa(rt, agora)) {
      // Reuso: revoga a família ANTES de travar o usuário, e isso é seguro. Este ramo só trava linhas de
      // `refresh_token` (UPDATE) e grava auditoria (sem FK para `usuario`); não pede a trava do usuário
      // depois. A exclusão de conta trava usuário → tokens; aqui há só tokens, então não há ciclo de espera
      // (deadlock). Se a conta for excluída ao mesmo tempo, o UPDATE espera ou afeta 0 linhas, e o
      // resultado é o mesmo: sessão recusada.
      await repos.refreshTokens.revogarFamilia(rt.familiaId, agora);
      await this.auditar(cx, ctx, {
        acao: ACOES_AUDITORIA.AUTH_REFRESH_REUSO,
        atorId: null,
        alvoId: rt.usuarioId,
        detalhe: { familiaId: rt.familiaId },
      });
      return ok(recusado(sessaoInvalida()));
    }

    if (agora.getTime() >= rt.expiraEm.getTime()) return ok(recusado(sessaoInvalida()));

    // Trava o usuário antes de mexer nos tokens: ordem usuário → tokens, a mesma da exclusão de
    // conta (sem ela, renovar e excluir ao mesmo tempo podiam se travar mutuamente).
    const usuario = await repos.usuarios.buscarPorIdParaAtualizar(rt.usuarioId);
    if (!usuario || usuario.status === 'BLOQUEADO') {
      await repos.refreshTokens.revogarFamilia(rt.familiaId, agora);
      return ok(recusado(sessaoInvalida()));
    }

    // Com o usuário travado, a leitura abaixo vê o que a renovação concorrente já gravou. Retentativa
    // dentro da janela emite um token novo na mesma família sem consumir de novo: o antigo já foi consumido.
    const consumiu = rt.usadoEm === null && (await repos.refreshTokens.consumir(rt.id, agora));
    if (!consumiu) {
      const atual = await repos.refreshTokens.buscarPorHash(this.deps.tokens.hash(entrada.refreshToken));
      if (!atual || !emRetentativa(atual, agora)) return ok(recusado(sessaoInvalida()));
    }

    await repos.usuarios.registrarAcesso(usuario.id, agora);
    const sessao = await emitirSessao(repos, this.deps, usuario, rt.familiaId, {
      // O token novo herda o user agent do anterior se a renovação não trouxer um (RF-AUT-08).
      userAgent: entrada.userAgent ?? rt.userAgent,
      ip: ctx.ip ?? null,
    });
    return ok(sucesso(sessao));
  }
}
