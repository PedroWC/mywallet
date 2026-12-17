import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import { type Centavos, Competencia, deDecimal } from '../../../shared-kernel';
import type { DadosParcelamento, Parcelamento, ParcelamentoVisao } from '../domain/parcelamento';
import type { RepositorioParcelamentos } from '../domain/repositorios';

type Linha = {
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
};

type LinhaVisao = Linha & {
  meio_nome: string;
  responsavel_nome: string;
  categoria_nome: string | null;
  categoria_grupo: string | null;
  restantes: number;
  valor_restante: string;
};

const COLUNAS = `p.id, p.descricao, p.estabelecimento, p.valor_parcela, p.total_parcelas,
  to_char(p.data_compra, 'YYYY-MM-DD') AS data_compra,
  to_char(p.primeira_competencia, 'YYYY-MM-DD') AS primeira_competencia,
  p.meio_pagamento_id, p.responsavel_id, p.categoria_id, p.cancelado_em`;

// Parcelas restantes = lançamentos do parcelamento com competência >= atual (cancelamento apaga as futuras).
const COLUNAS_VISAO = `${COLUNAS}, m.nome AS meio_nome, rs.nome AS responsavel_nome,
  c.nome AS categoria_nome, c.grupo_orcamento AS categoria_grupo,
  (SELECT COUNT(*) FROM lancamento l
    WHERE l.parcelamento_id = p.id AND l.usuario_id = p.usuario_id
      AND l.competencia >= to_date($1, 'YYYY-MM-DD')) AS restantes,
  (SELECT coalesce(SUM(l.valor), 0) FROM lancamento l
    WHERE l.parcelamento_id = p.id AND l.usuario_id = p.usuario_id
      AND l.competencia >= to_date($1, 'YYYY-MM-DD')) AS valor_restante`;

const JUNCOES = `FROM parcelamento p
  JOIN meio_pagamento m ON m.id = p.meio_pagamento_id AND m.usuario_id = p.usuario_id
  JOIN responsavel rs ON rs.id = p.responsavel_id AND rs.usuario_id = p.usuario_id
  LEFT JOIN categoria c ON c.id = p.categoria_id AND c.usuario_id = p.usuario_id`;

const paraParcelamento = (l: Linha): Parcelamento => ({
  id: l.id,
  descricao: l.descricao,
  estabelecimento: l.estabelecimento,
  valorParcela: deDecimal(l.valor_parcela),
  totalParcelas: l.total_parcelas,
  dataCompra: l.data_compra,
  primeiraCompetencia: Competencia.daData(l.primeira_competencia),
  meioPagamentoId: l.meio_pagamento_id,
  responsavelId: l.responsavel_id,
  categoriaId: l.categoria_id,
  canceladoEm: l.cancelado_em,
});

const paraVisao = (l: LinhaVisao): ParcelamentoVisao => ({
  ...paraParcelamento(l),
  meioNome: l.meio_nome,
  responsavelNome: l.responsavel_nome,
  categoriaNome: l.categoria_nome,
  categoriaGrupo: l.categoria_grupo,
  parcelasRestantes: l.restantes,
  valorRestante: deDecimal(l.valor_restante),
});

export class ParcelamentoRepositorioPostgres implements RepositorioParcelamentos {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async criar(d: DadosParcelamento): Promise<number> {
    const [l] = await consultar<{ id: number }>(
      this.cx,
      `INSERT INTO parcelamento (usuario_id, descricao, estabelecimento, valor_parcela, total_parcelas,
         data_compra, primeira_competencia, meio_pagamento_id, responsavel_id, categoria_id)
       VALUES ($1, $2, $3, ($4::numeric / 100), $5,
         to_date($6, 'YYYY-MM-DD'), to_date($7, 'YYYY-MM-DD'), $8, $9, $10)
       RETURNING id`,
      [
        this.usuarioId,
        d.descricao,
        d.estabelecimento,
        d.valorParcela,
        d.totalParcelas,
        d.dataCompra,
        d.primeiraCompetencia.primeiroDia(),
        d.meioPagamentoId,
        d.responsavelId,
        d.categoriaId,
      ],
    );
    return (l as { id: number }).id;
  }

  async buscar(id: number, competenciaAtual: Competencia): Promise<ParcelamentoVisao | null> {
    const [l] = await consultar<LinhaVisao>(
      this.cx,
      `SELECT ${COLUNAS_VISAO} ${JUNCOES} WHERE p.id = $2 AND p.usuario_id = $3`,
      [competenciaAtual.primeiroDia(), id, this.usuarioId],
    );
    return l ? paraVisao(l) : null;
  }

  async buscarParaAtualizar(id: number): Promise<Parcelamento | null> {
    const [l] = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM parcelamento p WHERE p.id = $1 AND p.usuario_id = $2 FOR UPDATE`,
      [id, this.usuarioId],
    );
    return l ? paraParcelamento(l) : null;
  }

  async listar(competenciaAtual: Competencia): Promise<ParcelamentoVisao[]> {
    const r = await consultar<LinhaVisao>(
      this.cx,
      `SELECT ${COLUNAS_VISAO} ${JUNCOES}
       WHERE p.usuario_id = $2
       ORDER BY p.data_compra DESC, p.id DESC`,
      [competenciaAtual.primeiroDia(), this.usuarioId],
    );
    return r.map(paraVisao);
  }

  async atualizar(
    id: number,
    d: { valorParcela: Centavos; responsavelId: number; categoriaId: number | null },
  ): Promise<void> {
    await executar(
      this.cx,
      `UPDATE parcelamento SET valor_parcela = ($1::numeric / 100), responsavel_id = $2, categoria_id = $3
       WHERE id = $4 AND usuario_id = $5`,
      [d.valorParcela, d.responsavelId, d.categoriaId, id, this.usuarioId],
    );
  }

  async marcarCancelado(id: number): Promise<void> {
    await executar(
      this.cx,
      `UPDATE parcelamento SET cancelado_em = now()
       WHERE id = $1 AND usuario_id = $2 AND cancelado_em IS NULL`,
      [id, this.usuarioId],
    );
  }

  async aVencer(
    competenciaAtual: Competencia,
  ): Promise<{ competencia: Competencia; quantidade: number; total: Centavos }[]> {
    const r = await consultar<{ competencia: string; quantidade: number; total: string }>(
      this.cx,
      `SELECT to_char(l.competencia, 'YYYY-MM-DD') AS competencia, COUNT(*) AS quantidade,
              SUM(l.valor) AS total
       FROM lancamento l
       JOIN parcelamento p ON p.id = l.parcelamento_id AND p.usuario_id = l.usuario_id
       WHERE l.usuario_id = $1 AND l.competencia >= to_date($2, 'YYYY-MM-DD')
       GROUP BY l.competencia
       ORDER BY l.competencia`,
      [this.usuarioId, competenciaAtual.primeiroDia()],
    );
    return r.map((l) => ({
      competencia: Competencia.daData(l.competencia),
      quantidade: l.quantidade,
      total: deDecimal(l.total),
    }));
  }
}
