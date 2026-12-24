import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirAlvoPermitido, exigirPermissao } from '../../../application/permissoes';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { CasoDeUsoIdentity } from './deps';
import { resumoDoUsuario, type UsuarioResumoAdmin } from './resumo-usuario';

type Entrada = { usuarioId: number };
type Saida = { usuario: UsuarioResumoAdmin; alterado: boolean };

/** HU-05 #2. */
export class DesbloquearUsuario<Cx> extends CasoDeUsoIdentity<Entrada, Saida, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'CONTAS_ATENDER');
  }

  protected override async executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx): Promise<Result<Saida>> {
    const repos = this.deps.repos(cx);
    const alvo = await repos.usuarios.buscarPorIdParaAtualizar(entrada.usuarioId);
    if (!alvo) return falha(naoEncontrado());
    const podeAgir = exigirAlvoPermitido(ctx, alvo.papel);
    if (!podeAgir.ok) return podeAgir;
    if (alvo.status === 'ATIVO') return ok({ usuario: resumoDoUsuario(alvo), alterado: false });

    await repos.usuarios.atualizarStatus(alvo.id, 'ATIVO', this.deps.relogio.agora());
    // Recomeça sem falhas nem bloqueio temporário (não mexe em ultimo_login_em).
    await repos.usuarios.registrarFalhaLogin(alvo.id, 0, null);
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.USUARIO_DESBLOQUEADO,
      atorId: ctx.usuarioId,
      alvoId: alvo.id,
      entidade: 'usuario',
      entidadeId: alvo.id,
    });
    return ok({ usuario: resumoDoUsuario({ ...alvo, status: 'ATIVO' }), alterado: true });
  }
}
