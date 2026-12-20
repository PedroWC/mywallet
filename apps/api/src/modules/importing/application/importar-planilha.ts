import type { MapeamentoPlanilha } from '@extrato/shared';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import type { ContextoExecucao } from '../../../application/contexto';
import { ok, type Result } from '../../../shared-kernel';
import type { PlanilhaLida } from '../domain';
import type { DepsImporting } from './deps';
import { lerPlanilha, prepararImportacao } from './previa-planilha';

export interface EntradaImportarPlanilha {
  bytes: Uint8Array;
  arquivoNome: string;
  mapeamento: MapeamentoPlanilha;
}

export interface ResultadoImportacao {
  importacaoId: number;
  importados: number;
  jaImportados: number;
  ignorados: number;
  pendencias: number;
}

/** Problemas guardados no relatório (só `{ aba, linha, motivo }`). */
const MAX_PROBLEMAS_RELATORIO = 1000;

/**
 * HU-25 #3/#5, UC-14 passo 5: registro `importacao` e lançamentos na MESMA UoW, idempotente por
 * `chave_importacao` (RN-IMP-06). Nenhum estado entre prévia e confirmação: o arquivo é reenviado.
 */
export class ImportarPlanilha<Cx> extends CasoDeUsoFinanceiro<
  EntradaImportarPlanilha & { planilha: PlanilhaLida },
  ResultadoImportacao,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsImporting<Cx>,
  ) {
    super(uow);
  }

  /** Revisão final #9: autoriza, lê o arquivo fora da transação e só então abre a UoW. */
  override async rodar(
    e: EntradaImportarPlanilha,
    ctx: ContextoExecucao,
  ): Promise<Result<ResultadoImportacao>> {
    const autorizado = this.autorizar({ ...e, planilha: { abas: [] } }, ctx);
    if (!autorizado.ok) return autorizado;
    const lida = await lerPlanilha(this.deps.leitor, e.bytes);
    if (!lida.ok) return lida;
    return super.rodar({ ...e, planilha: lida.valor }, ctx);
  }

  protected async executarPara(
    e: EntradaImportarPlanilha & { planilha: PlanilhaLida },
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<ResultadoImportacao>> {
    const prep = await prepararImportacao(this.deps, cx, usuarioId, e.planilha, e.mapeamento);
    if (!prep.ok) return prep;
    const { linhas, contagemBase, problemas } = prep.valor;
    const relatorio = (importados: number, jaImportados: number) =>
      JSON.stringify({
        contagem: { ...contagemBase, importados, jaImportados },
        problemas: problemas
          .slice(0, MAX_PROBLEMAS_RELATORIO)
          .map(({ aba, linha, motivo }) => ({ aba, linha, motivo })),
      });

    const importacoes = this.deps.importacoes(cx, usuarioId);
    const importacaoId = await importacoes.registrar({
      arquivoNome: e.arquivoNome.slice(0, 255),
      hashArquivo: this.deps.sha256(e.bytes),
      linhasLidas: contagemBase.lidas,
      linhasImportadas: 0,
      linhasIgnoradas: contagemBase.ignoradas,
      mapeamento: JSON.stringify(e.mapeamento),
      relatorio: relatorio(0, 0),
    });
    // ADR-18: a janela de histórico vale para a competência mais antiga da planilha.
    const maisAntiga = linhas.map((l) => l.competencia).sort()[0];
    if (maisAntiga !== undefined) {
      const historico = await this.deps.guarda.garantirHistorico(cx, usuarioId, `${maisAntiga}-01`);
      if (!historico.ok) return historico;
    }
    const { gravados, jaExistentes } = await this.deps.gravador(cx, usuarioId).gravar(linhas, importacaoId);
    // Só as linhas novas contam: reimportar a mesma planilha não consome cota (RN-IMP-06).
    const cota = await this.deps.guarda.garantirDepois(cx, usuarioId, 'lancamentosPorMes', gravados);
    if (!cota.ok) return cota;
    await importacoes.concluir(importacaoId, {
      linhasImportadas: gravados,
      relatorio: relatorio(gravados, jaExistentes),
    });
    return ok({
      importacaoId,
      importados: gravados,
      jaImportados: jaExistentes,
      ignorados: contagemBase.ignoradas,
      pendencias: contagemBase.pendencias,
    });
  }
}
