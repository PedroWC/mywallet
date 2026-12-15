import type { DadosDoUsuarioDoModulo } from '../../../application/dados-do-usuario';
import type { Conexao } from '../../../infra/oracle/conexao';
import { isoOuNulo, linhas } from '../../../infra/oracle/linhas';
import { deDecimalOracle } from '../../../shared-kernel';

type LinhaLancamento = {
  ID: number;
  TIPO: string;
  DATA_LANCAMENTO: string;
  COMPETENCIA: string;
  COMPETENCIA_MANUAL: number;
  ESTABELECIMENTO: string;
  OBSERVACAO: string | null;
  VALOR: number;
  MEIO_PAGAMENTO_ID: number;
  RESPONSAVEL_ID: number;
  CATEGORIA_ID: number | null;
  PAGO_COM_RESERVA: number;
  A_CONFIRMAR: number;
  CONFERIDO: number;
  RECORRENCIA_ID: number | null;
  PARCELAMENTO_ID: number | null;
  PARCELA_NUMERO: number | null;
  IMPORTACAO_ID: number | null;
  CRIADO_EM: Date;
};

type LinhaRecorrencia = {
  ID: number;
  DESCRICAO: string;
  ESTABELECIMENTO: string;
  TIPO: string;
  VALOR_PADRAO: number;
  VALOR_VARIAVEL: number;
  DIA_MES: number;
  MEIO_PAGAMENTO_ID: number;
  RESPONSAVEL_ID: number;
  CATEGORIA_ID: number | null;
  ATIVA: number;
  INICIO_COMPETENCIA: string;
  FIM_COMPETENCIA: string | null;
  CRIADO_EM: Date;
};

type LinhaParcelamento = {
  ID: number;
  DESCRICAO: string;
  ESTABELECIMENTO: string;
  VALOR_PARCELA: number;
  TOTAL_PARCELAS: number;
  DATA_COMPRA: string;
  PRIMEIRA_COMPETENCIA: string;
  MEIO_PAGAMENTO_ID: number;
  RESPONSAVEL_ID: number;
  CATEGORIA_ID: number | null;
  CANCELADO_EM: Date | null;
  CRIADO_EM: Date;
};

/**
 * Exporta e remove as tabelas do `ledger` (só do usuário; RN-ISO-01). Sem
 * `estabelecimento_normalizado` nem `chave_importacao` (dados internos de busca e deduplicação).
 */
export class DadosLedgerOracle implements DadosDoUsuarioDoModulo<Conexao> {
  async exportar(cx: Conexao, usuarioId: number) {
    const b = { usuarioId };
    const lancamentos = await linhas<LinhaLancamento>(
      cx,
      `SELECT id, tipo, TO_CHAR(data_lancamento, 'YYYY-MM-DD') AS data_lancamento,
              TO_CHAR(competencia, 'YYYY-MM') AS competencia, competencia_manual, estabelecimento,
              observacao, valor, meio_pagamento_id, responsavel_id, categoria_id, pago_com_reserva,
              a_confirmar, conferido, recorrencia_id, parcelamento_id, parcela_numero, importacao_id,
              criado_em
       FROM lancamento WHERE usuario_id = :usuarioId ORDER BY id`,
      b,
    );
    const recorrencias = await linhas<LinhaRecorrencia>(
      cx,
      `SELECT id, descricao, estabelecimento, tipo, valor_padrao, valor_variavel, dia_mes,
              meio_pagamento_id, responsavel_id, categoria_id, ativa,
              TO_CHAR(inicio_competencia, 'YYYY-MM') AS inicio_competencia,
              TO_CHAR(fim_competencia, 'YYYY-MM') AS fim_competencia, criado_em
       FROM recorrencia WHERE usuario_id = :usuarioId ORDER BY id`,
      b,
    );
    const parcelamentos = await linhas<LinhaParcelamento>(
      cx,
      `SELECT id, descricao, estabelecimento, valor_parcela, total_parcelas,
              TO_CHAR(data_compra, 'YYYY-MM-DD') AS data_compra,
              TO_CHAR(primeira_competencia, 'YYYY-MM') AS primeira_competencia,
              meio_pagamento_id, responsavel_id, categoria_id, cancelado_em, criado_em
       FROM parcelamento WHERE usuario_id = :usuarioId ORDER BY id`,
      b,
    );
    return {
      lancamentos: lancamentos.map((l) => ({
        id: l.ID,
        tipo: l.TIPO,
        data: l.DATA_LANCAMENTO,
        competencia: l.COMPETENCIA,
        competenciaManual: l.COMPETENCIA_MANUAL === 1,
        estabelecimento: l.ESTABELECIMENTO,
        observacao: l.OBSERVACAO,
        valor: deDecimalOracle(l.VALOR),
        meioPagamentoId: l.MEIO_PAGAMENTO_ID,
        responsavelId: l.RESPONSAVEL_ID,
        categoriaId: l.CATEGORIA_ID,
        pagoComReserva: l.PAGO_COM_RESERVA === 1,
        aConfirmar: l.A_CONFIRMAR === 1,
        conferido: l.CONFERIDO === 1,
        recorrenciaId: l.RECORRENCIA_ID,
        parcelamentoId: l.PARCELAMENTO_ID,
        parcelaNumero: l.PARCELA_NUMERO,
        importacaoId: l.IMPORTACAO_ID,
        criadoEm: l.CRIADO_EM.toISOString(),
      })),
      recorrencias: recorrencias.map((l) => ({
        id: l.ID,
        descricao: l.DESCRICAO,
        estabelecimento: l.ESTABELECIMENTO,
        tipo: l.TIPO,
        valorPadrao: deDecimalOracle(l.VALOR_PADRAO),
        valorVariavel: l.VALOR_VARIAVEL === 1,
        diaMes: l.DIA_MES,
        meioPagamentoId: l.MEIO_PAGAMENTO_ID,
        responsavelId: l.RESPONSAVEL_ID,
        categoriaId: l.CATEGORIA_ID,
        ativa: l.ATIVA === 1,
        inicioCompetencia: l.INICIO_COMPETENCIA,
        fimCompetencia: l.FIM_COMPETENCIA,
        criadoEm: l.CRIADO_EM.toISOString(),
      })),
      parcelamentos: parcelamentos.map((l) => ({
        id: l.ID,
        descricao: l.DESCRICAO,
        estabelecimento: l.ESTABELECIMENTO,
        valorParcela: deDecimalOracle(l.VALOR_PARCELA),
        totalParcelas: l.TOTAL_PARCELAS,
        dataCompra: l.DATA_COMPRA,
        primeiraCompetencia: l.PRIMEIRA_COMPETENCIA,
        meioPagamentoId: l.MEIO_PAGAMENTO_ID,
        responsavelId: l.RESPONSAVEL_ID,
        categoriaId: l.CATEGORIA_ID,
        canceladoEm: isoOuNulo(l.CANCELADO_EM),
        criadoEm: l.CRIADO_EM.toISOString(),
      })),
    };
  }

  /**
   * `idempotencia` é removida aqui de propósito, inclusive as linhas com `acerto_id` (do
   * `settlement`): a tabela nasceu no ledger e uma única remoção evita dividi-la entre módulos.
   */
  async remover(cx: Conexao, usuarioId: number): Promise<void> {
    for (const sql of [
      'DELETE FROM idempotencia WHERE usuario_id = :usuarioId',
      'DELETE FROM lancamento WHERE usuario_id = :usuarioId',
      'DELETE FROM recorrencia WHERE usuario_id = :usuarioId',
      'DELETE FROM parcelamento WHERE usuario_id = :usuarioId',
    ]) {
      await cx.execute(sql, { usuarioId });
    }
  }
}
