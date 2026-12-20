import type { Conexao } from '../../../infra/postgres/conexao';
import { ehViolacaoDoIndice } from '../../../infra/postgres/erros-postgres';
import { comPontoDeSalvamento, consultar, executar, type Parametro } from '../../../infra/postgres/linhas';
import {
  type Centavos,
  Competencia,
  type DataCivil,
  deDecimal,
  falha,
  ok,
  type Result,
} from '../../../shared-kernel';
import { fixoJaGeradoNaCompetencia } from '../domain/erros';
import type { FiltroLancamentos } from '../domain/filtro';
import type {
  DadosLancamento,
  Lancamento,
  LancamentoVisao,
  OrigemLancamento,
  TipoLancamento,
} from '../domain/lancamento';
import type { RepositorioLancamentos, SugestaoEstabelecimento } from '../domain/repositorios';
import { compilar, deFiltro, escaparLike, porUsuario } from './especificacoes';

type Linha = {
  id: number;
  tipo: TipoLancamento;
  data_lancamento: string;
  competencia: string;
  competencia_manual: boolean;
  estabelecimento: string;
  estabelecimento_normalizado: string;
  observacao: string | null;
  valor: string;
  meio_pagamento_id: number | null;
  responsavel_id: number;
  categoria_id: number | null;
  pago_com_reserva: boolean;
  a_confirmar: boolean;
  conferido: boolean;
  conferido_em: Date | null;
  parcelamento_id: number | null;
  recorrencia_id: number | null;
  parcela_numero: number | null;
  importacao_id: number | null;
  chave_importacao: string | null;
  origem: OrigemLancamento;
  criado_em: Date;
};

type LinhaVisao = Linha & {
  meio_nome: string | null;
  responsavel_nome: string;
  responsavel_titular: boolean;
  categoria_nome: string | null;
  categoria_grupo: string | null;
  parcela_total: number | null;
};

const COLUNAS = `l.id, l.tipo, to_char(l.data_lancamento, 'YYYY-MM-DD') AS data_lancamento,
  to_char(l.competencia, 'YYYY-MM-DD') AS competencia, l.competencia_manual, l.estabelecimento,
  l.estabelecimento_normalizado, l.observacao, l.valor, l.meio_pagamento_id, l.responsavel_id,
  l.categoria_id, l.pago_com_reserva, l.a_confirmar, l.conferido, l.conferido_em,
  l.parcelamento_id, l.recorrencia_id, l.parcela_numero, l.importacao_id, l.chave_importacao, l.origem, l.criado_em`;

const COLUNAS_VISAO = `${COLUNAS}, m.nome AS meio_nome, r.nome AS responsavel_nome,
  r.titular AS responsavel_titular, c.nome AS categoria_nome, c.grupo_orcamento AS categoria_grupo,
  pc.total_parcelas AS parcela_total`;

const JUNCOES = `FROM lancamento l
  LEFT JOIN meio_pagamento m ON m.id = l.meio_pagamento_id AND m.usuario_id = l.usuario_id
  JOIN responsavel r ON r.id = l.responsavel_id AND r.usuario_id = l.usuario_id
  LEFT JOIN categoria c ON c.id = l.categoria_id AND c.usuario_id = l.usuario_id
  LEFT JOIN parcelamento pc ON pc.id = l.parcelamento_id AND pc.usuario_id = l.usuario_id`;

const paraLancamento = (l: Linha): Lancamento => ({
  id: l.id,
  tipo: l.tipo,
  data: l.data_lancamento,
  competencia: Competencia.daData(l.competencia),
  competenciaManual: l.competencia_manual,
  estabelecimento: l.estabelecimento,
  estabelecimentoNormalizado: l.estabelecimento_normalizado,
  observacao: l.observacao,
  valor: deDecimal(l.valor),
  meioPagamentoId: l.meio_pagamento_id,
  responsavelId: l.responsavel_id,
  categoriaId: l.categoria_id,
  pagoComReserva: l.pago_com_reserva,
  aConfirmar: l.a_confirmar,
  conferido: l.conferido,
  conferidoEm: l.conferido_em,
  parcelamentoId: l.parcelamento_id,
  recorrenciaId: l.recorrencia_id,
  parcelaNumero: l.parcela_numero,
  importacaoId: l.importacao_id,
  chaveImportacao: l.chave_importacao,
  origem: l.origem,
  criadoEm: l.criado_em,
});

const paraVisao = (l: LinhaVisao): LancamentoVisao => ({
  ...paraLancamento(l),
  meioNome: l.meio_nome,
  responsavelNome: l.responsavel_nome,
  responsavelTitular: l.responsavel_titular,
  categoriaNome: l.categoria_nome,
  categoriaGrupo: l.categoria_grupo,
  parcelaTotal: l.parcela_total,
});

/** Centavos inteiros → reais, em `numeric` exato (sem ponto flutuante; RNF-19, ADR-03). */
const emReais = (marcador: string): string => `(${marcador}::numeric / 100)`;

/** Colunas gravadas por `inserir` e `atualizar`, na ordem dos parâmetros de `dadosDe`. */
function dadosDe(d: DadosLancamento): Parametro[] {
  return [
    d.tipo,
    d.data,
    d.competencia.primeiroDia(),
    d.competenciaManual,
    d.estabelecimento,
    d.estabelecimentoNormalizado,
    d.observacao,
    d.valor,
    d.meioPagamentoId,
    d.responsavelId,
    d.categoriaId,
    d.pagoComReserva,
    d.aConfirmar,
    d.conferido,
    d.conferidoEm,
  ];
}

const INSERIR = `INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, competencia_manual,
    estabelecimento, estabelecimento_normalizado, observacao, valor, meio_pagamento_id,
    responsavel_id, categoria_id, pago_com_reserva, a_confirmar, conferido, conferido_em,
    parcelamento_id, parcela_numero, recorrencia_id, importacao_id, chave_importacao, origem)
  VALUES ($1, $2, to_date($3, 'YYYY-MM-DD'), to_date($4, 'YYYY-MM-DD'), $5, $6, $7, $8, ${emReais('$9')},
    $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22)`;

export class LancamentoRepositorioPostgres implements RepositorioLancamentos {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  private parametrosDeInsercao(d: DadosLancamento, origem: OrigemLancamento): Parametro[] {
    // O domínio garante o par parcelamento/número; ck_lanc_parcela recusa o resto.
    return [
      this.usuarioId,
      ...dadosDe(d),
      d.parcelamentoId,
      d.parcelaNumero,
      d.recorrenciaId,
      d.importacaoId,
      d.chaveImportacao,
      origem,
    ];
  }

  async inserir(d: DadosLancamento, origem: OrigemLancamento = 'APP'): Promise<number> {
    const [l] = await consultar<{ id: number }>(
      this.cx,
      `${INSERIR} RETURNING id`,
      this.parametrosDeInsercao(d, origem),
    );
    return (l as { id: number }).id;
  }

  async buscar(id: number): Promise<LancamentoVisao | null> {
    const [l] = await consultar<LinhaVisao>(
      this.cx,
      `SELECT ${COLUNAS_VISAO} ${JUNCOES} WHERE l.id = $1 AND l.usuario_id = $2`,
      [id, this.usuarioId],
    );
    return l ? paraVisao(l) : null;
  }

  async buscarParaAtualizar(id: number): Promise<Lancamento | null> {
    const [l] = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM lancamento l WHERE l.id = $1 AND l.usuario_id = $2 FOR UPDATE`,
      [id, this.usuarioId],
    );
    return l ? paraLancamento(l) : null;
  }

  async atualizar(id: number, d: DadosLancamento): Promise<Result<void>> {
    try {
      await comPontoDeSalvamento(this.cx, () => this.atualizarLinha(id, d));
      return ok(undefined);
    } catch (e) {
      // Mover um fixo gerado para uma competência em que ele já foi gerado (RN-REC-04).
      if (ehViolacaoDoIndice(e, 'UX_LANC_RECORRENCIA_COMP')) return falha(fixoJaGeradoNaCompetencia());
      throw e;
    }
  }

  private async atualizarLinha(id: number, d: DadosLancamento): Promise<void> {
    await executar(
      this.cx,
      `UPDATE lancamento SET tipo = $1, data_lancamento = to_date($2, 'YYYY-MM-DD'),
         competencia = to_date($3, 'YYYY-MM-DD'), competencia_manual = $4, estabelecimento = $5,
         estabelecimento_normalizado = $6, observacao = $7, valor = ${emReais('$8')},
         meio_pagamento_id = $9, responsavel_id = $10, categoria_id = $11, pago_com_reserva = $12,
         a_confirmar = $13, conferido = $14, conferido_em = $15, atualizado_em = now()
       WHERE id = $16 AND usuario_id = $17`,
      [...dadosDe(d), id, this.usuarioId],
    );
  }

  async inserirSeAusente(d: DadosLancamento): Promise<number | null> {
    // Só `ux_lanc_recorrencia_comp` é tolerado; as demais violações (parcela, chave de importação) sobem.
    const [l] = await consultar<{ id: number }>(
      this.cx,
      `${INSERIR} ON CONFLICT (recorrencia_id, competencia) WHERE recorrencia_id IS NOT NULL DO NOTHING
       RETURNING id`,
      this.parametrosDeInsercao(d, 'APP'),
    );
    return l?.id ?? null;
  }

  async atualizarCategoria(id: number, categoriaId: number): Promise<void> {
    await executar(
      this.cx,
      'UPDATE lancamento SET categoria_id = $1, atualizado_em = now() WHERE id = $2 AND usuario_id = $3',
      [categoriaId, id, this.usuarioId],
    );
  }

  async travarVarios(ids: number[]): Promise<number[]> {
    const r = await consultar<{ id: number }>(
      this.cx,
      `SELECT l.id FROM lancamento l
       WHERE l.usuario_id = $1 AND l.id = ANY($2::int[])
       ORDER BY l.id FOR UPDATE`,
      [this.usuarioId, ids],
    );
    return r.map((l) => l.id);
  }

  async idsSemCategoriaPorTipo(ids: number[]): Promise<number[]> {
    const r = await consultar<{ id: number }>(
      this.cx,
      `SELECT l.id FROM lancamento l
       WHERE l.usuario_id = $1 AND l.id = ANY($2::int[]) AND l.tipo IN ('RECEITA', 'APORTE_RESERVA')`,
      [this.usuarioId, ids],
    );
    return r.map((l) => l.id);
  }

  async atualizarEmLote(ids: number[], c: { categoriaId?: number; responsavelId?: number }): Promise<number> {
    const params: Parametro[] = [this.usuarioId, ids];
    const sets = ['atualizado_em = now()'];
    if (c.categoriaId !== undefined) sets.push(`categoria_id = $${params.push(c.categoriaId)}`);
    if (c.responsavelId !== undefined) sets.push(`responsavel_id = $${params.push(c.responsavelId)}`);
    return executar(
      this.cx,
      `UPDATE lancamento SET ${sets.join(', ')} WHERE usuario_id = $1 AND id = ANY($2::int[])`,
      params,
    );
  }

  async atualizarParcela(
    id: number,
    d: { valor: Centavos; responsavelId: number; categoriaId: number | null },
  ): Promise<void> {
    await executar(
      this.cx,
      // RN-LAN-08: valor novo desfaz a conferência (o item da fatura é desvinculado pelo caso de uso).
      `UPDATE lancamento SET
         conferido = CASE WHEN valor <> ${emReais('$1')} THEN false ELSE conferido END,
         conferido_em = CASE WHEN valor <> ${emReais('$1')} THEN NULL ELSE conferido_em END,
         valor = ${emReais('$1')}, responsavel_id = $2, categoria_id = $3, atualizado_em = now()
       WHERE id = $4 AND usuario_id = $5`,
      [d.valor, d.responsavelId, d.categoriaId, id, this.usuarioId],
    );
  }

  async excluirVarios(ids: number[]): Promise<void> {
    await executar(this.cx, 'DELETE FROM lancamento WHERE usuario_id = $1 AND id = ANY($2::int[])', [
      this.usuarioId,
      ids,
    ]);
  }

  async daParcelamento(parcelamentoId: number): Promise<LancamentoVisao[]> {
    const r = await consultar<LinhaVisao>(
      this.cx,
      `SELECT ${COLUNAS_VISAO} ${JUNCOES}
       WHERE l.parcelamento_id = $1 AND l.usuario_id = $2
       ORDER BY l.parcela_numero, l.id`,
      [parcelamentoId, this.usuarioId],
    );
    return r.map(paraVisao);
  }

  async listarDaCompetencia(c: Competencia): Promise<LancamentoVisao[]> {
    const spec = compilar(deFiltro(this.usuarioId, { competencia: c }));
    const r = await consultar<LinhaVisao>(
      this.cx,
      `SELECT ${COLUNAS_VISAO} ${JUNCOES}
       WHERE ${spec.sql}
       ORDER BY l.data_lancamento, l.id`,
      spec.params,
    );
    return r.map(paraVisao);
  }

  async excluir(id: number): Promise<void> {
    await executar(this.cx, 'DELETE FROM lancamento WHERE id = $1 AND usuario_id = $2', [id, this.usuarioId]);
  }

  async buscarDuplicados(c: {
    data: DataCivil;
    valor: Centavos;
    estabelecimentoNormalizado: string;
    excetoId?: number;
  }): Promise<LancamentoVisao[]> {
    const r = await consultar<LinhaVisao>(
      this.cx,
      `SELECT ${COLUNAS_VISAO} ${JUNCOES}
       WHERE l.usuario_id = $1
         AND l.data_lancamento = to_date($2, 'YYYY-MM-DD')
         AND l.valor = ${emReais('$3')}
         AND l.estabelecimento_normalizado = $4
         AND ($5::integer IS NULL OR l.id <> $5::integer)
       ORDER BY l.criado_em DESC, l.id DESC
       LIMIT 3`,
      [this.usuarioId, c.data, c.valor, c.estabelecimentoNormalizado, c.excetoId ?? null],
    );
    return r.map(paraVisao);
  }

  async listar(
    f: FiltroLancamentos,
    p: { pagina: number; tamanho: number },
  ): Promise<{ itens: LancamentoVisao[]; total: number; saidas: Centavos; entradas: Centavos }> {
    const spec = compilar(deFiltro(this.usuarioId, f));
    const [t] = await consultar<{ total: number; saidas: string | null; entradas: string | null }>(
      this.cx,
      `SELECT COUNT(*) AS total,
         SUM(CASE WHEN l.tipo IN ('DESPESA', 'APORTE_RESERVA') THEN l.valor END) AS saidas,
         SUM(CASE WHEN l.tipo IN ('RECEITA', 'ESTORNO') THEN l.valor END) AS entradas
       FROM lancamento l WHERE ${spec.sql}`,
      spec.params,
    );
    const n = spec.params.length;
    const r = await consultar<LinhaVisao>(
      this.cx,
      `SELECT ${COLUNAS_VISAO} ${JUNCOES}
       WHERE ${spec.sql}
       ORDER BY l.data_lancamento DESC, l.id DESC
       LIMIT $${n + 1} OFFSET $${n + 2}`,
      [...spec.params, p.tamanho, (p.pagina - 1) * p.tamanho],
    );
    return {
      itens: r.map(paraVisao),
      total: t?.total ?? 0,
      saidas: deDecimal(t?.saidas ?? 0),
      entradas: deDecimal(t?.entradas ?? 0),
    };
  }

  async sugerir(prefixoNormalizado: string, limite: number): Promise<SugestaoEstabelecimento[]> {
    const r = await consultar<{
      estabelecimento: string;
      tipo: TipoLancamento;
      meio_id: number | null;
      responsavel_id: number | null;
      categoria_id: number | null;
    }>(
      this.cx,
      `SELECT x.estabelecimento, x.tipo, m.id AS meio_id, r.id AS responsavel_id, c.id AS categoria_id
       FROM (
         SELECT l.estabelecimento, l.tipo, l.meio_pagamento_id, l.responsavel_id, l.categoria_id,
                l.criado_em, l.id,
                -- Último lançado (criado_em), não a data do lançamento: retroativos contam como recentes.
                ROW_NUMBER() OVER (PARTITION BY l.estabelecimento_normalizado
                                   ORDER BY l.criado_em DESC, l.id DESC) AS rn
         FROM lancamento l
         WHERE l.usuario_id = $1
           AND l.estabelecimento_normalizado LIKE $2::text || '%' ESCAPE '\\'
       ) x
       LEFT JOIN meio_pagamento m ON m.id = x.meio_pagamento_id AND m.usuario_id = $1 AND m.ativo
       LEFT JOIN responsavel r ON r.id = x.responsavel_id AND r.usuario_id = $1 AND r.ativo
       LEFT JOIN categoria c ON c.id = x.categoria_id AND c.usuario_id = $1 AND c.ativa
       WHERE x.rn = 1
       ORDER BY x.criado_em DESC, x.id DESC
       LIMIT $3`,
      [this.usuarioId, escaparLike(prefixoNormalizado), limite],
    );
    return r.map((l) => ({
      estabelecimento: l.estabelecimento,
      tipo: l.tipo,
      meioPagamentoId: l.meio_id,
      responsavelId: l.responsavel_id,
      categoriaId: l.categoria_id,
    }));
  }

  async ultimoMeioAtivoUsado(): Promise<number | null> {
    const spec = compilar(porUsuario(this.usuarioId));
    const [r] = await consultar<{ meio_id: number }>(
      this.cx,
      `SELECT m.id AS meio_id
       FROM lancamento l
       JOIN meio_pagamento m ON m.id = l.meio_pagamento_id AND m.usuario_id = l.usuario_id AND m.ativo
       WHERE ${spec.sql}
       ORDER BY l.criado_em DESC, l.id DESC
       LIMIT 1`,
      spec.params,
    );
    return r?.meio_id ?? null;
  }
}
