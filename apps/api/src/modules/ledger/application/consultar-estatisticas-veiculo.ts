import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { type DataCivil, dataNoFuso, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { type Agrupamento, calcularEstatisticas, type Estatisticas } from '../domain/estatisticas-veiculo';
import type { DepsLedger } from './deps';

export type EntradaEstatisticasVeiculo = {
  veiculoId: number;
  de?: DataCivil | undefined;
  ate?: DataCivil | undefined;
  agrupar: Agrupamento;
};
export type SaidaEstatisticasVeiculo = Estatisticas & {
  veiculo: { id: number; nome: string };
  periodo: { de: DataCivil; ate: DataCivil; agrupar: Agrupamento };
};

/** Primeiro dia do mês 11 meses antes de `hoje`: "últimos 12 meses" inclusive o corrente. */
function inicioDosUltimosDozeMeses(hoje: DataCivil): DataCivil {
  const indice = Number(hoje.slice(0, 4)) * 12 + (Number(hoje.slice(5, 7)) - 1) - 11;
  const ano = Math.floor(indice / 12);
  const mes = (indice % 12) + 1;
  return `${ano}-${String(mes).padStart(2, '0')}-01`;
}

/** F3 (RN-VEI-05..07): estatísticas de um veículo do usuário; outro usuário ou id inexistente = 404. */
export class ConsultarEstatisticasVeiculo<Cx> extends CasoDeUsoFinanceiro<
  EntradaEstatisticasVeiculo,
  SaidaEstatisticasVeiculo,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    entrada: EntradaEstatisticasVeiculo,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SaidaEstatisticasVeiculo>> {
    const repo = this.deps.repos(cx, usuarioId).abastecimentos;
    const veiculo = await repo.veiculo(entrada.veiculoId);
    if (!veiculo) return falha(naoEncontrado());
    const hoje = dataNoFuso(this.deps.relogio.agora(), await this.deps.cadastros(cx, usuarioId).fuso());
    const ate = entrada.ate ?? hoje;
    const de = entrada.de ?? inicioDosUltimosDozeMeses(ate);
    const pontos = await repo.doVeiculo(veiculo.id);
    return ok({
      ...calcularEstatisticas(pontos, { de, ate, agrupar: entrada.agrupar }),
      veiculo,
      periodo: { de, ate, agrupar: entrada.agrupar },
    });
  }
}
