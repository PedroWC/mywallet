import type { DadosDoUsuarioDoModulo } from '../../../application/dados-do-usuario';
import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar, isoOuNulo } from '../../../infra/postgres/linhas';
import { deDecimal } from '../../../shared-kernel';

type LinhaLancamento = {
  id: number;
  tipo: string;
  data_lancamento: string;
  competencia: string;
  competencia_manual: boolean;
  estabelecimento: string;
  observacao: string | null;
  valor: string;
  meio_pagamento_id: number | null;
  responsavel_id: number;
  categoria_id: number | null;
  pago_com_reserva: boolean;
  a_confirmar: boolean;
  conferido: boolean;
  recorrencia_id: number | null;
  parcelamento_id: number | null;
  parcela_numero: number | null;
  importacao_id: number | null;
  criado_em: Date;
};

type LinhaRecorrencia = {
  id: number;
  descricao: string;
  estabelecimento: string;
  tipo: string;
  valor_padrao: string;
  valor_variavel: boolean;
  dia_mes: number;
  meio_pagamento_id: number | null;
  responsavel_id: number;
  categoria_id: number | null;
  ativa: boolean;
  inicio_competencia: string;
  fim_competencia: string | null;
  criado_em: Date;
};

type LinhaParcelamento = {
  id: number;
  descricao: string;
  estabelecimento: string;
  valor_parcela: string;
  total_parcelas: number;
  data_compra: string;
  primeira_competencia: string;
  meio_pagamento_id: number;
  responsavel_id: number;
  categoria_id: number | null;
  cancelado_em: Date | null;
  criado_em: Date;
};

/** Cópia temporária do excluído (RN-LAN-18): os filhos vêm em JSON, com `valor` em texto decimal. */
type LinhaExcluido = LinhaLancamento & {
  excluido_em: Date;
  divisoes: string;
  abastecimento: string | null;
  etiquetas: string;
};

const COLUNAS_LANCAMENTO = `id, tipo, to_char(data_lancamento, 'YYYY-MM-DD') AS data_lancamento,
              to_char(competencia, 'YYYY-MM') AS competencia, competencia_manual, estabelecimento,
              observacao, valor, meio_pagamento_id, responsavel_id, categoria_id, pago_com_reserva,
              a_confirmar, conferido, recorrencia_id, parcelamento_id, parcela_numero, importacao_id,
              criado_em`;

const paraLancamentoExportado = (l: LinhaLancamento) => ({
  id: l.id,
  tipo: l.tipo,
  data: l.data_lancamento,
  competencia: l.competencia,
  competenciaManual: l.competencia_manual,
  estabelecimento: l.estabelecimento,
  observacao: l.observacao,
  valor: deDecimal(l.valor),
  meioPagamentoId: l.meio_pagamento_id,
  responsavelId: l.responsavel_id,
  categoriaId: l.categoria_id,
  pagoComReserva: l.pago_com_reserva,
  aConfirmar: l.a_confirmar,
  conferido: l.conferido,
  recorrenciaId: l.recorrencia_id,
  parcelamentoId: l.parcelamento_id,
  parcelaNumero: l.parcela_numero,
  importacaoId: l.importacao_id,
  criadoEm: l.criado_em.toISOString(),
});

/**
 * Exporta e remove as tabelas do `ledger` (só do usuário; RN-ISO-01). Sem
 * `estabelecimento_normalizado` nem `chave_importacao` (dados internos de busca e deduplicação).
 */
export class DadosLedgerPostgres implements DadosDoUsuarioDoModulo<Conexao> {
  async exportar(cx: Conexao, usuarioId: number) {
    const b = [usuarioId];
    const lancamentos = await consultar<LinhaLancamento>(
      cx,
      `SELECT ${COLUNAS_LANCAMENTO}
       FROM lancamento WHERE usuario_id = $1 ORDER BY id`,
      b,
    );
    const excluidos = await consultar<LinhaExcluido>(
      cx,
      `SELECT ${COLUNAS_LANCAMENTO}, x.excluido_em,
              (SELECT COALESCE(jsonb_agg(jsonb_build_object('responsavel_id', d.responsavel_id,
                                                            'valor', d.valor::text) ORDER BY d.id), '[]')
                 FROM jsonb_populate_recordset(NULL::lancamento_divisao, x.dados->'divisoes') d) AS divisoes,
              (SELECT jsonb_build_object('veiculoId', a.veiculo_id, 'odometroKm', a.odometro_km,
                        'precoLitroMilesimos', (a.preco_litro * 1000)::int, 'litrosMl', (a.litros * 1000)::int,
                        'combustivel', a.combustivel, 'tanqueCheio', a.tanque_cheio)
                 FROM jsonb_populate_record(NULL::abastecimento,
                        NULLIF(x.dados->'abastecimento', 'null'::jsonb)) a
                WHERE a.lancamento_id IS NOT NULL) AS abastecimento,
              x.dados->'etiquetas' AS etiquetas
       FROM lancamento_excluido x, jsonb_populate_record(NULL::lancamento, x.dados->'lancamento') l
       WHERE x.usuario_id = $1 ORDER BY l.id`,
      b,
    );
    const divisoes = await consultar<{ lancamento_id: number; responsavel_id: number; valor: string }>(
      cx,
      'SELECT lancamento_id, responsavel_id, valor FROM lancamento_divisao WHERE usuario_id = $1 ORDER BY id',
      b,
    );
    const etiquetas = await consultar<{ id: number; nome: string; criado_em: Date }>(
      cx,
      'SELECT id, nome, criado_em FROM etiqueta WHERE usuario_id = $1 ORDER BY id',
      b,
    );
    const vinculos = await consultar<{ lancamento_id: number; etiqueta_id: number }>(
      cx,
      'SELECT lancamento_id, etiqueta_id FROM lancamento_etiqueta WHERE usuario_id = $1 ORDER BY lancamento_id, etiqueta_id',
      b,
    );
    const recorrencias = await consultar<LinhaRecorrencia>(
      cx,
      `SELECT id, descricao, estabelecimento, tipo, valor_padrao, valor_variavel, dia_mes,
              meio_pagamento_id, responsavel_id, categoria_id, ativa,
              to_char(inicio_competencia, 'YYYY-MM') AS inicio_competencia,
              to_char(fim_competencia, 'YYYY-MM') AS fim_competencia, criado_em
       FROM recorrencia WHERE usuario_id = $1 ORDER BY id`,
      b,
    );
    const parcelamentos = await consultar<LinhaParcelamento>(
      cx,
      `SELECT id, descricao, estabelecimento, valor_parcela, total_parcelas,
              to_char(data_compra, 'YYYY-MM-DD') AS data_compra,
              to_char(primeira_competencia, 'YYYY-MM') AS primeira_competencia,
              meio_pagamento_id, responsavel_id, categoria_id, cancelado_em, criado_em
       FROM parcelamento WHERE usuario_id = $1 ORDER BY id`,
      b,
    );
    return {
      lancamentos: lancamentos.map(paraLancamentoExportado),
      lancamentosExcluidos: excluidos.map((l) => ({
        ...paraLancamentoExportado(l),
        excluidoEm: l.excluido_em.toISOString(),
        divisoes: (JSON.parse(l.divisoes) as { responsavel_id: number; valor: string }[]).map((d) => ({
          responsavelId: d.responsavel_id,
          valor: deDecimal(d.valor),
        })),
        abastecimento: l.abastecimento === null ? null : (JSON.parse(l.abastecimento) as object),
        etiquetaIds: JSON.parse(l.etiquetas) as number[],
      })),
      divisoes: divisoes.map((d) => ({
        lancamentoId: d.lancamento_id,
        responsavelId: d.responsavel_id,
        valor: deDecimal(d.valor),
      })),
      etiquetas: etiquetas.map((e) => ({ id: e.id, nome: e.nome, criadoEm: e.criado_em.toISOString() })),
      vinculosEtiqueta: vinculos.map((v) => ({ lancamentoId: v.lancamento_id, etiquetaId: v.etiqueta_id })),
      recorrencias: recorrencias.map((l) => ({
        id: l.id,
        descricao: l.descricao,
        estabelecimento: l.estabelecimento,
        tipo: l.tipo,
        valorPadrao: deDecimal(l.valor_padrao),
        valorVariavel: l.valor_variavel,
        diaMes: l.dia_mes,
        meioPagamentoId: l.meio_pagamento_id,
        responsavelId: l.responsavel_id,
        categoriaId: l.categoria_id,
        ativa: l.ativa,
        inicioCompetencia: l.inicio_competencia,
        fimCompetencia: l.fim_competencia,
        criadoEm: l.criado_em.toISOString(),
      })),
      parcelamentos: parcelamentos.map((l) => ({
        id: l.id,
        descricao: l.descricao,
        estabelecimento: l.estabelecimento,
        valorParcela: deDecimal(l.valor_parcela),
        totalParcelas: l.total_parcelas,
        dataCompra: l.data_compra,
        primeiraCompetencia: l.primeira_competencia,
        meioPagamentoId: l.meio_pagamento_id,
        responsavelId: l.responsavel_id,
        categoriaId: l.categoria_id,
        canceladoEm: isoOuNulo(l.cancelado_em),
        criadoEm: l.criado_em.toISOString(),
      })),
    };
  }

  /**
   * `idempotencia` é removida aqui de propósito, inclusive as linhas com `acerto_id` (do
   * `settlement`): a tabela nasceu no ledger e uma única remoção evita dividi-la entre módulos.
   */
  async remover(cx: Conexao, usuarioId: number): Promise<void> {
    for (const sql of [
      'DELETE FROM idempotencia WHERE usuario_id = $1',
      'DELETE FROM lancamento WHERE usuario_id = $1',
      'DELETE FROM lancamento_excluido WHERE usuario_id = $1',
      'DELETE FROM recorrencia WHERE usuario_id = $1',
      'DELETE FROM parcelamento WHERE usuario_id = $1',
    ]) {
      await executar(cx, sql, [usuarioId]);
    }
  }
}
