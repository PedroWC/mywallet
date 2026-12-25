import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirAlvoPermitido, exigirPermissao } from '../../../application/permissoes';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { verificarUltimoAdmin } from '../domain/ultimo-admin';
import { CasoDeUsoIdentity } from './deps';
import { resumoDoUsuario, type UsuarioResumoAdmin } from './resumo-usuario';

type Entrada = { usuarioId: number };
type Saida = { usuario: UsuarioResumoAdmin; alterado: boolean };

/** HU-05 #1, #3, #5 / RN-USR-06, RN-USR-07. */
export class BloquearUsuario<Cx> extends CasoDeUsoIdentity<Entrada, Saida, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'CONTAS_ATENDER');
  }

  protected override async executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx): Promise<Result<Saida>> {
    const repos = this.deps.repos(cx);
    const agora = this.deps.relogio.agora();
    // Trava os admins ativos antes de ler o alvo: dois admins se bloqueando em paralelo
    // se serializam aqui e o segundo enxerga o resultado do primeiro (nunca zero admins).
    const adminsAtivos = await repos.usuarios.travarAdminsAtivos();
    const alvo = await repos.usuarios.buscarPorIdParaAtualizar(entrada.usuarioId);
    if (!alvo) return falha(naoEncontrado());
    const podeAgir = exigirAlvoPermitido(ctx, alvo.papel);
    if (!podeAgir.ok) return podeAgir;
    if (alvo.status === 'BLOQUEADO') return ok({ usuario: resumoDoUsuario(alvo), alterado: false });

    const permitido = verificarUltimoAdmin(alvo, adminsAtivos);
    if (!permitido.ok) return permitido;

    await repos.usuarios.atualizarStatus(alvo.id, 'BLOQUEADO', agora);
    // RN-USR-06: sem sessão e sem link de redefinição pendente.
    await repos.refreshTokens.revogarTodasDoUsuario(alvo.id, agora);
    await repos.usuarios.invalidarAccessTokens(alvo.id, agora);
    await repos.resetSenha.invalidarPendentes(alvo.id, agora);
    // ADR-15: o token de API não pode voltar a valer só porque o usuário foi desbloqueado depois.
    await repos.tokensApi.revogarTodosDoUsuario(alvo.id, agora);
    // RN-PLA-06: sem acesso, a pessoa não conseguiria cancelar; o cartão para de ser cobrado aqui.
    const renovacaoEncerrada = await this.deps.cobranca.encerrarRenovacao(cx, alvo.id, agora);
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.USUARIO_BLOQUEADO,
      atorId: ctx.usuarioId,
      alvoId: alvo.id,
      entidade: 'usuario',
      entidadeId: alvo.id,
      ...(renovacaoEncerrada ? { detalhe: { renovacaoEncerrada } } : {}),
    });
    return ok({ usuario: resumoDoUsuario({ ...alvo, status: 'BLOQUEADO' }), alterado: true });
  }
}
