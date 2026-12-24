import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import { ErroDeNegocio, falha, ok, type Result } from '../../../shared-kernel';
import type { RegistroAuditoria } from '../domain/repositorios';
import { CasoDeUsoIdentity } from './deps';

type Entrada = { pagina: number; tamanho: number };
type Saida = { itens: RegistroAuditoria[]; total: number; pagina: number; tamanho: number };

const TAMANHO_MAXIMO = 100;

/** HU-05 #5. */
export class ListarAuditoria<Cx> extends CasoDeUsoIdentity<Entrada, Saida, Cx> {
  protected override autorizar(_entrada: Entrada, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'SISTEMA');
  }

  protected override async executar(
    entrada: Entrada,
    _ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<Saida>> {
    const { pagina, tamanho } = entrada;
    if (
      !Number.isInteger(pagina) ||
      pagina < 1 ||
      !Number.isInteger(tamanho) ||
      tamanho < 1 ||
      tamanho > TAMANHO_MAXIMO
    ) {
      return falha(
        new ErroDeNegocio(
          'VALIDACAO',
          'PAGINACAO_INVALIDA',
          `Use página ≥ 1 e tamanho de 1 a ${TAMANHO_MAXIMO}.`,
        ),
      );
    }
    const { itens, total } = await this.deps.repos(cx).auditoria.listar({ pagina, tamanho });
    return ok({ itens, total, pagina, tamanho });
  }
}
