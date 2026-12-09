import type { MapeamentoPlanilha } from '@extrato/shared';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { ok, type Result } from '../../../shared-kernel';
import type { DepsImporting } from './deps';
import { prepararImportacao } from './previa-planilha';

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
  EntradaImportarPlanilha,
  ResultadoImportacao,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsImporting<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    e: EntradaImportarPlanilha,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<ResultadoImportacao>> {
    const prep = await prepararImportacao(this.deps, cx, usuarioId, e.bytes, e.mapeamento);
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
    const { gravados, jaExistentes } = await this.deps.gravador(cx, usuarioId).gravar(linhas, importacaoId);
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
