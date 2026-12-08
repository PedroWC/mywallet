import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import {
  type Centavos,
  Competencia,
  falha,
  normalizarEstabelecimento,
  ok,
  type Result,
} from '../../../shared-kernel';
import type { FiltroLancamentos } from '../domain/filtro';
import type { LancamentoVisao, TipoLancamento } from '../domain/lancamento';
import type { DepsLedger } from './deps';

export type FiltroListagem = {
  competencia?: string;
  meioId?: number;
  responsavelId?: number;
  categoriaId?: number;
  semCategoria?: boolean;
  tipo?: TipoLancamento;
  texto?: string;
  conferido?: boolean;
};
export type EntradaListarLancamentos = { filtro: FiltroListagem; pagina: number; tamanho: number };
export type SaidaListarLancamentos = {
  itens: LancamentoVisao[];
  total: number;
  saidas: Centavos;
  entradas: Centavos;
};

/** HU-12 / RF-LAN-09: filtros combinados, paginação e totais por efeito (RN-LAN-01). */
export class ListarLancamentos<Cx> extends CasoDeUsoFinanceiro<
  EntradaListarLancamentos,
  SaidaListarLancamentos,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { filtro, pagina, tamanho }: EntradaListarLancamentos,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SaidaListarLancamentos>> {
    const { competencia, texto, ...resto } = filtro;
    const f: FiltroLancamentos = { ...resto };
    if (competencia !== undefined) {
      const c = Competencia.parse(competencia);
      if (!c.ok) return falha(c.erro);
      f.competencia = c.valor;
    }
    if (texto !== undefined) {
      const n = normalizarEstabelecimento(texto);
      if (n !== '') f.texto = n;
    }
    return ok(await this.deps.repos(cx, usuarioId).lancamentos.listar(f, { pagina, tamanho }));
  }
}
