import oracledb from 'oracledb';
import type { Conexao } from '../../../infra/oracle/conexao';
import { type Centavos, Competencia, deDecimalOracle } from '../../../shared-kernel';
import type { DadosParcelamento, Parcelamento, ParcelamentoVisao } from '../domain/parcelamento';
import type { RepositorioParcelamentos } from '../domain/repositorios';

type Linha = {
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
};

type LinhaVisao = Linha & {
  MEIO_NOME: string;
  RESPONSAVEL_NOME: string;
  CATEGORIA_NOME: string | null;
  CATEGORIA_GRUPO: string | null;
  RESTANTES: number;
  VALOR_RESTANTE: number;
};

const COLUNAS = `p.id, p.descricao, p.estabelecimento, p.valor_parcela, p.total_parcelas,
  TO_CHAR(p.data_compra, 'YYYY-MM-DD') AS data_compra,
  TO_CHAR(p.primeira_competencia, 'YYYY-MM-DD') AS primeira_competencia,
  p.meio_pagamento_id, p.responsavel_id, p.categoria_id, p.cancelado_em`;

// Parcelas restantes = lançamentos do parcelamento com competência >= atual (cancelamento apaga as futuras).
const COLUNAS_VISAO = `${COLUNAS}, m.nome AS meio_nome, rs.nome AS responsavel_nome,
  c.nome AS categoria_nome, c.grupo_orcamento AS categoria_grupo,
  (SELECT COUNT(*) FROM lancamento l
    WHERE l.parcelamento_id = p.id AND l.usuario_id = p.usuario_id
      AND l.competencia >= TO_DATE(:comp, 'YYYY-MM-DD')) AS restantes,
  (SELECT NVL(SUM(l.valor), 0) FROM lancamento l
    WHERE l.parcelamento_id = p.id AND l.usuario_id = p.usuario_id
      AND l.competencia >= TO_DATE(:comp, 'YYYY-MM-DD')) AS valor_restante`;

const JUNCOES = `FROM parcelamento p
  JOIN meio_pagamento m ON m.id = p.meio_pagamento_id AND m.usuario_id = p.usuario_id
  JOIN responsavel rs ON rs.id = p.responsavel_id AND rs.usuario_id = p.usuario_id
  LEFT JOIN categoria c ON c.id = p.categoria_id AND c.usuario_id = p.usuario_id`;

const paraParcelamento = (l: Linha): Parcelamento => ({
  id: l.ID,
  descricao: l.DESCRICAO,
  estabelecimento: l.ESTABELECIMENTO,
  valorParcela: deDecimalOracle(l.VALOR_PARCELA),
  totalParcelas: l.TOTAL_PARCELAS,
  dataCompra: l.DATA_COMPRA,
  primeiraCompetencia: Competencia.daData(l.PRIMEIRA_COMPETENCIA),
  meioPagamentoId: l.MEIO_PAGAMENTO_ID,
  responsavelId: l.RESPONSAVEL_ID,
  categoriaId: l.CATEGORIA_ID,
  canceladoEm: l.CANCELADO_EM,
});

const paraVisao = (l: LinhaVisao): ParcelamentoVisao => ({
  ...paraParcelamento(l),
  meioNome: l.MEIO_NOME,
  responsavelNome: l.RESPONSAVEL_NOME,
  categoriaNome: l.CATEGORIA_NOME,
  categoriaGrupo: l.CATEGORIA_GRUPO,
  parcelasRestantes: l.RESTANTES,
  valorRestante: deDecimalOracle(l.VALOR_RESTANTE),
});

export class ParcelamentoRepositorioOracle implements RepositorioParcelamentos {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async criar(d: DadosParcelamento): Promise<number> {
    const r = await this.cx.execute(
      `INSERT INTO parcelamento (usuario_id, descricao, estabelecimento, valor_parcela, total_parcelas,
         data_compra, primeira_competencia, meio_pagamento_id, responsavel_id, categoria_id)
       VALUES (:usuarioId, :descricao, :estabelecimento, (:valorParcela / 100), :total,
         TO_DATE(:dataCompra, 'YYYY-MM-DD'), TO_DATE(:primeira, 'YYYY-MM-DD'), :meioId, :responsavelId,
         :categoriaId)
       RETURNING id INTO :id`,
      {
        usuarioId: this.usuarioId,
        descricao: d.descricao,
        estabelecimento: d.estabelecimento,
        valorParcela: d.valorParcela,
        total: d.totalParcelas,
        dataCompra: d.dataCompra,
        primeira: d.primeiraCompetencia.primeiroDia(),
        meioId: d.meioPagamentoId,
        responsavelId: d.responsavelId,
        categoriaId: d.categoriaId,
        id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      } as never,
    );
    return (r.outBinds as { id: number[] }).id[0] as number;
  }

  async buscar(id: number, competenciaAtual: Competencia): Promise<ParcelamentoVisao | null> {
    const r = await this.cx.execute<LinhaVisao>(
      `SELECT ${COLUNAS_VISAO} ${JUNCOES} WHERE p.id = :id AND p.usuario_id = :usuarioId`,
      { id, usuarioId: this.usuarioId, comp: competenciaAtual.primeiroDia() },
    );
    const l = r.rows?.[0];
    return l ? paraVisao(l) : null;
  }

  async buscarParaAtualizar(id: number): Promise<Parcelamento | null> {
    const r = await this.cx.execute<Linha>(
      `SELECT ${COLUNAS} FROM parcelamento p
       WHERE p.id = :id AND p.usuario_id = :usuarioId FOR UPDATE`,
      { id, usuarioId: this.usuarioId },
    );
    const l = r.rows?.[0];
    return l ? paraParcelamento(l) : null;
  }

  async listar(competenciaAtual: Competencia): Promise<ParcelamentoVisao[]> {
    const r = await this.cx.execute<LinhaVisao>(
      `SELECT ${COLUNAS_VISAO} ${JUNCOES}
       WHERE p.usuario_id = :usuarioId
       ORDER BY p.data_compra DESC, p.id DESC`,
      { usuarioId: this.usuarioId, comp: competenciaAtual.primeiroDia() },
    );
    return (r.rows ?? []).map(paraVisao);
  }

  async atualizar(
    id: number,
    d: { valorParcela: Centavos; responsavelId: number; categoriaId: number | null },
  ): Promise<void> {
    await this.cx.execute(
      `UPDATE parcelamento SET valor_parcela = (:valorParcela / 100), responsavel_id = :responsavelId,
         categoria_id = :categoriaId
       WHERE id = :id AND usuario_id = :usuarioId`,
      {
        valorParcela: d.valorParcela,
        responsavelId: d.responsavelId,
        categoriaId: d.categoriaId,
        id,
        usuarioId: this.usuarioId,
      },
    );
  }

  async marcarCancelado(id: number): Promise<void> {
    await this.cx.execute(
      `UPDATE parcelamento SET cancelado_em = SYSTIMESTAMP
       WHERE id = :id AND usuario_id = :usuarioId AND cancelado_em IS NULL`,
      { id, usuarioId: this.usuarioId },
    );
  }

  async aVencer(
    competenciaAtual: Competencia,
  ): Promise<{ competencia: Competencia; quantidade: number; total: Centavos }[]> {
    const r = await this.cx.execute<{ COMPETENCIA: string; QUANTIDADE: number; TOTAL: number }>(
      `SELECT TO_CHAR(l.competencia, 'YYYY-MM-DD') AS competencia, COUNT(*) AS quantidade,
              SUM(l.valor) AS total
       FROM lancamento l
       JOIN parcelamento p ON p.id = l.parcelamento_id AND p.usuario_id = l.usuario_id
       WHERE l.usuario_id = :usuarioId AND l.competencia >= TO_DATE(:comp, 'YYYY-MM-DD')
       GROUP BY l.competencia
       ORDER BY l.competencia`,
      { usuarioId: this.usuarioId, comp: competenciaAtual.primeiroDia() },
    );
    return (r.rows ?? []).map((l) => ({
      competencia: Competencia.daData(l.COMPETENCIA),
      quantidade: l.QUANTIDADE,
      total: deDecimalOracle(l.TOTAL),
    }));
  }
}
