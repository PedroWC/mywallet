import type { parcelamentoAtualizacaoSchema } from '@extrato/shared';
import type { z } from 'zod';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { parcelamentoCancelado } from '../domain/erros';
import { parcelasAfetadas } from '../domain/parcelamento';
import { competenciaAtual, type DetalheParcelamento, detalharParcelamento } from './consultar-parcelamento';
import type { DepsLedger } from './deps';
import { resolverReferencias } from './referencias';

export type EntradaAtualizarParcelamento = {
  id: number;
  dados: z.output<typeof parcelamentoAtualizacaoSchema>;
};

/** HU-15 #4 / RN-PAR-04: só as parcelas futuras, não conferidas e fora de fatura fechada (RN-LAN-09). */
export class AtualizarParcelamento<Cx> extends CasoDeUsoFinanceiro<
  EntradaAtualizarParcelamento,
  DetalheParcelamento,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { id, dados }: EntradaAtualizarParcelamento,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<DetalheParcelamento>> {
    const repos = this.deps.repos(cx, usuarioId);
    const atual = await repos.parcelamentos.buscarParaAtualizar(id);
    if (!atual) return falha(naoEncontrado());
    if (atual.canceladoEm !== null) return falha(parcelamentoCancelado());

    const refs = await resolverReferencias(
      this.deps.cadastros(cx, usuarioId),
      { meioPagamentoId: atual.meioPagamentoId, ...dados },
      {
        exigirAtivos: {
          meio: false,
          responsavel: dados.responsavelId !== atual.responsavelId,
          categoria: dados.categoriaId !== atual.categoriaId,
        },
      },
    );
    if (!refs.ok) return refs;

    const hoje = await competenciaAtual(this.deps, cx, usuarioId);
    const gateway = this.deps.faturaFechada(cx, usuarioId);
    const afetadas = parcelasAfetadas(await repos.lancamentos.daParcelamento(id), hoje);
    // Trava as faturas ligadas às parcelas antes de ler o status (serializa com fechar).
    const fechadas = await gateway.travarEVerificar(afetadas.map((p) => p.id));
    const valorMudou: number[] = [];
    for (const p of afetadas) {
      if (fechadas.has(p.id)) continue;
      await repos.lancamentos.atualizarParcela(p.id, {
        valor: dados.valorParcela,
        responsavelId: dados.responsavelId,
        categoriaId: dados.categoriaId,
      });
      if (p.valor !== dados.valorParcela) valorMudou.push(p.id);
    }
    // RN-LAN-08: parcela com valor novo deixa de casar com o item da fatura em conferência.
    if (valorMudou.length > 0) await this.deps.vinculoFatura(cx, usuarioId).desvincular(valorMudou);
    await repos.parcelamentos.atualizar(id, dados);
    const d = await detalharParcelamento(this.deps, cx, usuarioId, id, hoje);
    return d ? ok(d) : falha(naoEncontrado());
  }
}
