import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import {
  type AumentoDeFixo,
  detectarAumentos,
  type SugestaoFixo,
  sugerirFixos,
} from '../domain/sugestoes-fixo';
import { competenciaAtual } from './consultar-parcelamento';
import type { DepsLedger } from './deps';

export type SaidaSugestoes = { sugestoes: SugestaoFixo[]; aumentos: AumentoDeFixo[] };

/** Meses de histórico lidos: os 3 da sequência mais o mês anterior de folga. */
const MESES_DE_HISTORICO = 4;

/** #5: despesas que se repetem e ainda não são fixo, e fixos que subiram de valor. Somente leitura. */
export class SugerirFixos<Cx> extends CasoDeUsoFinanceiro<Record<string, never>, SaidaSugestoes, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    _: Record<string, never>,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SaidaSugestoes>> {
    const atual = await competenciaAtual(this.deps, cx, usuarioId);
    const repos = this.deps.repos(cx, usuarioId);
    const fixos = (await repos.recorrencias.listar()).filter(
      (r) => r.ativa && (r.fimCompetencia === null || r.fimCompetencia.compare(atual) >= 0),
    );
    const candidatos = await repos.recorrencias.candidatosASugestao(
      atual.adicionarMeses(-MESES_DE_HISTORICO),
    );
    const ultimos = await repos.recorrencias.ultimosDeFixosAtivos();
    return ok({
      sugestoes: sugerirFixos({ atual, candidatos, fixosAtivos: fixos }),
      aumentos: detectarAumentos({ atual, fixos, ultimos }),
    });
  }
}
