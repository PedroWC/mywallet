import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import { calcularPadroes, type PadroesLancamento } from './consultar-padroes';
import type { DepsLedger } from './deps';

export type CadastrosParaAgente = {
  meios: { id: number; nome: string; tipo: string }[];
  responsaveis: { id: number; nome: string; titular: boolean }[];
  /** `combustivel`: despesa nesta categoria aceita o bloco `abastecimento` (RN-VEI-02). */
  categorias: { id: number; nome: string; combustivel: boolean }[];
  veiculos: { id: number; nome: string; combustivelPadrao: string }[];
  padroes: PadroesLancamento;
};

/**
 * CA-13: o que o agente externo precisa para montar um lançamento (ids de meio, responsável e
 * categoria) e os padrões do formulário. Só cadastros **ativos** do dono do token (RN-ISO-01).
 */
export class ListarCadastrosAgente<Cx> extends CasoDeUsoFinanceiro<
  Record<string, never>,
  CadastrosParaAgente,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    _entrada: Record<string, never>,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<CadastrosParaAgente>> {
    const cadastros = this.deps.cadastros(cx, usuarioId);
    const meios = await cadastros.meiosAtivos();
    const responsaveis = await cadastros.responsaveis();
    const categorias = await cadastros.categorias();
    const veiculos = await cadastros.veiculosAtivos();
    return ok({
      meios,
      responsaveis: responsaveis
        .filter((r) => r.ativo)
        .map(({ id, nome, titular }) => ({ id, nome, titular })),
      categorias: categorias
        .filter((c) => c.ativo)
        .map(({ id, nome, combustivel }) => ({ id, nome, combustivel })),
      veiculos,
      padroes: await calcularPadroes(this.deps, cx, usuarioId),
    });
  }
}
