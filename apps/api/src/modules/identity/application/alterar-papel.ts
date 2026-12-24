import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { verificarUltimoAdmin } from '../domain/ultimo-admin';
import type { Papel } from '../domain/usuario';
import { CasoDeUsoIdentity } from './deps';
import { resumoDoUsuario, type UsuarioResumoAdmin } from './resumo-usuario';

type Entrada = { usuarioId: number; papel: Papel };
type Saida = { usuario: UsuarioResumoAdmin; alterado: boolean };

/** HU-05 #3 / RN-USR-07, RN-PAP-04: o último ADMIN não vira nenhum outro papel. */
export class AlterarPapel<Cx> extends CasoDeUsoIdentity<Entrada, Saida, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'SISTEMA');
  }

  protected override async executar(entrada: Entrada, ctx: ContextoExecucao, cx: Cx): Promise<Result<Saida>> {
    const repos = this.deps.repos(cx);
    const adminsAtivos = await repos.usuarios.travarAdminsAtivos();
    const alvo = await repos.usuarios.buscarPorIdParaAtualizar(entrada.usuarioId);
    if (!alvo) return falha(naoEncontrado());
    if (alvo.papel === entrada.papel) return ok({ usuario: resumoDoUsuario(alvo), alterado: false });

    if (entrada.papel !== 'ADMIN') {
      const permitido = verificarUltimoAdmin(alvo, adminsAtivos);
      if (!permitido.ok) return permitido;
    }
    await repos.usuarios.atualizarPapel(alvo.id, entrada.papel, this.deps.relogio.agora());
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.USUARIO_PAPEL_ALTERADO,
      atorId: ctx.usuarioId,
      alvoId: alvo.id,
      entidade: 'usuario',
      entidadeId: alvo.id,
      detalhe: { de: alvo.papel, para: entrada.papel },
    });
    return ok({ usuario: resumoDoUsuario({ ...alvo, papel: entrada.papel }), alterado: true });
  }
}
