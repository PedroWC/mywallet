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
    // Trava as faturas ligadas às parcelas antes do parcelamento e das parcelas: mesma ordem
    // fatura → lançamento do statement (evita deadlock). `daParcelamento` filtra `usuario_id`.
    const fechadas = await this.deps
      .faturaFechada(cx, usuarioId)
      .travarEVerificar((await repos.lancamentos.daParcelamento(id)).map((p) => p.id));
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
    const afetadas = parcelasAfetadas(await repos.lancamentos.daParcelamento(id), hoje);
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
    // #10: a edição do parcelamento reescreve valor e responsável das parcelas; a divisão delas não vale mais.
    await repos.divisoes.removerVarios(afetadas.filter((p) => !fechadas.has(p.id)).map((p) => p.id));
    // RN-LAN-08: parcela com valor novo deixa de casar com o item da fatura em conferência.
    if (valorMudou.length > 0) await this.deps.vinculoFatura(cx, usuarioId).desvincular(valorMudou);
    await repos.parcelamentos.atualizar(id, dados);
    const d = await detalharParcelamento(this.deps, cx, usuarioId, id, hoje);
    return d ? ok(d) : falha(naoEncontrado());
  }
}
