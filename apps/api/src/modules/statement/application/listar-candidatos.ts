import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { diasEntre, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { CandidatoDaFatura } from '../../ledger/application/lancamento-gateway';
import { tipoCompativel } from '../domain';
import type { DepsStatement } from './deps';
import { candidatosDaFatura } from './montar-conferencia';

export type CandidatoItem = CandidatoDaFatura & { diferencaDias: number };

/**
 * S-13 "Escolher outro lançamento" (HU-20 #5, RN-FAT-04): lançamentos do cartão na competência da
 * fatura, de tipo compatível com o item e livres (sem outro item vinculado), por |Δvalor| e Δdias.
 */
export class ListarCandidatos<Cx> extends CasoDeUsoFinanceiro<
  { faturaId: number; itemId: number },
  CandidatoItem[],
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsStatement<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { faturaId, itemId }: { faturaId: number; itemId: number },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<CandidatoItem[]>> {
    const faturas = this.deps.faturas(cx, usuarioId);
    const fatura = await faturas.buscar(faturaId);
    if (!fatura) return falha(naoEncontrado());
    const itens = await faturas.itens(faturaId);
    const item = itens.find((i) => i.id === itemId);
    if (!item) return falha(naoEncontrado());

    const ocupados = new Set(
      itens.filter((i) => i.id !== itemId && i.lancamentoId !== null).map((i) => i.lancamentoId),
    );
    const valorItem = Math.abs(item.valor);
    const candidatos = (await candidatosDaFatura(this.deps, cx, usuarioId, fatura))
      .filter((c) => !ocupados.has(c.id) && tipoCompativel(item.categoria, c.tipo))
      .map((c) => ({
        ...c,
        diferencaDias: Math.abs(diasEntre(item.data, c.data)),
        diferencaValor: Math.abs(valorItem - c.valor),
      }));
    candidatos.sort(
      (a, b) => a.diferencaValor - b.diferencaValor || a.diferencaDias - b.diferencaDias || a.id - b.id,
    );
    return ok(candidatos.map(({ diferencaValor: _d, ...c }) => c));
  }
}
