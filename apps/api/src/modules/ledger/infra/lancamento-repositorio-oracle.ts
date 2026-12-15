import oracledb from 'oracledb';
import type { Conexao } from '../../../infra/oracle/conexao';
import { ehViolacaoDoIndice } from '../../../infra/oracle/erros-oracle';
import {
  type Centavos,
  Competencia,
  type DataCivil,
  deDecimalOracle,
  falha,
  ok,
  type Result,
} from '../../../shared-kernel';
import { fixoJaGeradoNaCompetencia } from '../domain/erros';
import type { FiltroLancamentos } from '../domain/filtro';
import type { DadosLancamento, Lancamento, LancamentoVisao, TipoLancamento } from '../domain/lancamento';
import type { RepositorioLancamentos, SugestaoEstabelecimento } from '../domain/repositorios';
import { deFiltro, escaparLike, porUsuario } from './especificacoes';

type Linha = {
  ID: number;
  TIPO: TipoLancamento;
  DATA_LANCAMENTO: string;
  COMPETENCIA: string;
  COMPETENCIA_MANUAL: number;
  ESTABELECIMENTO: string;
  ESTABELECIMENTO_NORMALIZADO: string;
  OBSERVACAO: string | null;
  VALOR: number;
  MEIO_PAGAMENTO_ID: number;
  RESPONSAVEL_ID: number;
  CATEGORIA_ID: number | null;
  PAGO_COM_RESERVA: number;
  A_CONFIRMAR: number;
  CONFERIDO: number;
  CONFERIDO_EM: Date | null;
  PARCELAMENTO_ID: number | null;
  RECORRENCIA_ID: number | null;
  PARCELA_NUMERO: number | null;
  IMPORTACAO_ID: number | null;
  CHAVE_IMPORTACAO: string | null;
  CRIADO_EM: Date;
};

type LinhaVisao = Linha & {
  MEIO_NOME: string;
  RESPONSAVEL_NOME: string;
  RESPONSAVEL_TITULAR: number;
  CATEGORIA_NOME: string | null;
  CATEGORIA_GRUPO: string | null;
  PARCELA_TOTAL: number | null;
};

const COLUNAS = `l.id, l.tipo, TO_CHAR(l.data_lancamento, 'YYYY-MM-DD') AS data_lancamento,
  TO_CHAR(l.competencia, 'YYYY-MM-DD') AS competencia, l.competencia_manual, l.estabelecimento,
  l.estabelecimento_normalizado, l.observacao, l.valor, l.meio_pagamento_id, l.responsavel_id,
  l.categoria_id, l.pago_com_reserva, l.a_confirmar, l.conferido, l.conferido_em,
  l.parcelamento_id, l.recorrencia_id, l.parcela_numero, l.importacao_id, l.chave_importacao, l.criado_em`;

const COLUNAS_VISAO = `${COLUNAS}, m.nome AS meio_nome, r.nome AS responsavel_nome,
  r.titular AS responsavel_titular, c.nome AS categoria_nome, c.grupo_orcamento AS categoria_grupo,
  pc.total_parcelas AS parcela_total`;

const JUNCOES = `FROM lancamento l
  JOIN meio_pagamento m ON m.id = l.meio_pagamento_id AND m.usuario_id = l.usuario_id
  JOIN responsavel r ON r.id = l.responsavel_id AND r.usuario_id = l.usuario_id
  LEFT JOIN categoria c ON c.id = l.categoria_id AND c.usuario_id = l.usuario_id
  LEFT JOIN parcelamento pc ON pc.id = l.parcelamento_id AND pc.usuario_id = l.usuario_id`;

const paraLancamento = (l: Linha): Lancamento => ({
  id: l.ID,
  tipo: l.TIPO,
  data: l.DATA_LANCAMENTO,
  competencia: Competencia.daData(l.COMPETENCIA),
  competenciaManual: l.COMPETENCIA_MANUAL === 1,
  estabelecimento: l.ESTABELECIMENTO,
  estabelecimentoNormalizado: l.ESTABELECIMENTO_NORMALIZADO,
  observacao: l.OBSERVACAO,
  valor: deDecimalOracle(l.VALOR),
  meioPagamentoId: l.MEIO_PAGAMENTO_ID,
  responsavelId: l.RESPONSAVEL_ID,
  categoriaId: l.CATEGORIA_ID,
  pagoComReserva: l.PAGO_COM_RESERVA === 1,
  aConfirmar: l.A_CONFIRMAR === 1,
  conferido: l.CONFERIDO === 1,
  conferidoEm: l.CONFERIDO_EM,
  parcelamentoId: l.PARCELAMENTO_ID,
  recorrenciaId: l.RECORRENCIA_ID,
  parcelaNumero: l.PARCELA_NUMERO,
  importacaoId: l.IMPORTACAO_ID,
  chaveImportacao: l.CHAVE_IMPORTACAO,
  criadoEm: l.CRIADO_EM,
});

const paraVisao = (l: LinhaVisao): LancamentoVisao => ({
  ...paraLancamento(l),
  meioNome: l.MEIO_NOME,
  responsavelNome: l.RESPONSAVEL_NOME,
  responsavelTitular: l.RESPONSAVEL_TITULAR === 1,
  categoriaNome: l.CATEGORIA_NOME,
  categoriaGrupo: l.CATEGORIA_GRUPO,
  parcelaTotal: l.PARCELA_TOTAL,
});

/**
 * `:valor` vai em centavos inteiros (bind numérico exato) e o Oracle divide em NUMBER decimal:
 * independente de NLS_NUMERIC_CHARACTERS, sem texto nem ponto flutuante (RNF-19, ADR-03).
 */
const VALOR_EM_REAIS = '(:valor / 100)';

function bindsDeDados(d: DadosLancamento): Record<string, unknown> {
  return {
    tipo: d.tipo,
    data: d.data,
    comp: d.competencia.primeiroDia(),
    compManual: d.competenciaManual ? 1 : 0,
    estab: d.estabelecimento,
    estabNorm: d.estabelecimentoNormalizado,
    obs: d.observacao,
    valor: d.valor,
    meioId: d.meioPagamentoId,
    responsavelId: d.responsavelId,
    categoriaId: d.categoriaId,
    reserva: d.pagoComReserva ? 1 : 0,
    aConfirmar: d.aConfirmar ? 1 : 0,
    conferido: d.conferido ? 1 : 0,
    conferidoEm: { val: d.conferidoEm, type: oracledb.DB_TYPE_TIMESTAMP_TZ },
  };
}

export class LancamentoRepositorioOracle implements RepositorioLancamentos {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async inserir(d: DadosLancamento): Promise<number> {
    const r = await this.cx.execute(
      `INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, competencia_manual,
         estabelecimento, estabelecimento_normalizado, observacao, valor, meio_pagamento_id,
         responsavel_id, categoria_id, pago_com_reserva, a_confirmar, conferido, conferido_em,
         parcelamento_id, parcela_numero, recorrencia_id, importacao_id, chave_importacao)
       VALUES (:usuarioId, :tipo, TO_DATE(:data, 'YYYY-MM-DD'), TO_DATE(:comp, 'YYYY-MM-DD'), :compManual,
         :estab, :estabNorm, :obs, ${VALOR_EM_REAIS}, :meioId, :responsavelId, :categoriaId, :reserva,
         :aConfirmar, :conferido, :conferidoEm, :parcelamentoId, :parcelaNumero,
         :recorrenciaId, :importacaoId, :chaveImportacao)
       RETURNING id INTO :id`,
      {
        ...bindsDeDados(d),
        usuarioId: this.usuarioId,
        parcelamentoId: d.parcelamentoId,
        // O domínio garante o par parcelamento/número; ck_lanc_parcela recusa o resto.
        parcelaNumero: d.parcelaNumero,
        recorrenciaId: d.recorrenciaId,
        importacaoId: d.importacaoId,
        chaveImportacao: d.chaveImportacao,
        id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      },
    );
    return (r.outBinds as { id: number[] }).id[0] as number;
  }

  async buscar(id: number): Promise<LancamentoVisao | null> {
    const r = await this.cx.execute<LinhaVisao>(
      `SELECT ${COLUNAS_VISAO} ${JUNCOES} WHERE l.id = :id AND l.usuario_id = :usuarioId`,
      { id, usuarioId: this.usuarioId },
    );
    const l = r.rows?.[0];
    return l ? paraVisao(l) : null;
  }

  async buscarParaAtualizar(id: number): Promise<Lancamento | null> {
    const r = await this.cx.execute<Linha>(
      `SELECT ${COLUNAS} FROM lancamento l
       WHERE l.id = :id AND l.usuario_id = :usuarioId FOR UPDATE`,
      { id, usuarioId: this.usuarioId },
    );
    const l = r.rows?.[0];
    return l ? paraLancamento(l) : null;
  }

  async atualizar(id: number, d: DadosLancamento): Promise<Result<void>> {
    try {
      await this.atualizarLinha(id, d);
      return ok(undefined);
    } catch (e) {
      // Mover um fixo gerado para uma competência em que ele já foi gerado (RN-REC-04).
      if (ehViolacaoDoIndice(e, 'UX_LANC_RECORRENCIA_COMP')) return falha(fixoJaGeradoNaCompetencia());
      throw e;
    }
  }

  private async atualizarLinha(id: number, d: DadosLancamento): Promise<void> {
    await this.cx.execute(
      `UPDATE lancamento SET tipo = :tipo, data_lancamento = TO_DATE(:data, 'YYYY-MM-DD'),
         competencia = TO_DATE(:comp, 'YYYY-MM-DD'), competencia_manual = :compManual,
         estabelecimento = :estab, estabelecimento_normalizado = :estabNorm, observacao = :obs,
         valor = ${VALOR_EM_REAIS}, meio_pagamento_id = :meioId, responsavel_id = :responsavelId,
         categoria_id = :categoriaId, pago_com_reserva = :reserva, a_confirmar = :aConfirmar,
         conferido = :conferido, conferido_em = :conferidoEm, atualizado_em = SYSTIMESTAMP
       WHERE id = :id AND usuario_id = :usuarioId`,
      { ...bindsDeDados(d), id, usuarioId: this.usuarioId },
    );
  }

  async inserirSeAusente(d: DadosLancamento): Promise<number | null> {
    // O Oracle desfaz só a instrução que violou ux_lanc_recorrencia_comp; a transação segue.
    // Outras violações (ux_lanc_parcela, ux_lanc_chave_importacao) são erro de verdade e sobem.
    try {
      return await this.inserir(d);
    } catch (e) {
      if (ehViolacaoDoIndice(e, 'UX_LANC_RECORRENCIA_COMP')) return null;
      throw e;
    }
  }

  async atualizarCategoria(id: number, categoriaId: number): Promise<void> {
    await this.cx.execute(
      `UPDATE lancamento SET categoria_id = :categoriaId, atualizado_em = SYSTIMESTAMP
       WHERE id = :id AND usuario_id = :usuarioId`,
      { categoriaId, id, usuarioId: this.usuarioId },
    );
  }

  async travarVarios(ids: number[]): Promise<number[]> {
    const achados: number[] = [];
    for (let i = 0; i < ids.length; i += 500) {
      const binds: Record<string, number> = { usuarioId: this.usuarioId };
      const nomes = ids.slice(i, i + 500).map((id, j) => {
        binds[`id${j}`] = id;
        return `:id${j}`;
      });
      const r = await this.cx.execute<{ ID: number }>(
        `SELECT l.id FROM lancamento l
         WHERE l.usuario_id = :usuarioId AND l.id IN (${nomes.join(', ')})
         ORDER BY l.id FOR UPDATE`,
        binds,
      );
      for (const linha of r.rows ?? []) achados.push(linha.ID);
    }
    return achados;
  }

  async atualizarEmLote(ids: number[], c: { categoriaId?: number; responsavelId?: number }): Promise<number> {
    let total = 0;
    for (let i = 0; i < ids.length; i += 500) {
      const binds: Record<string, number> = { usuarioId: this.usuarioId };
      const nomes = ids.slice(i, i + 500).map((id, j) => {
        binds[`id${j}`] = id;
        return `:id${j}`;
      });
      const sets = ['atualizado_em = SYSTIMESTAMP'];
      if (c.categoriaId !== undefined) {
        sets.push('categoria_id = :categoriaId');
        binds.categoriaId = c.categoriaId;
      }
      if (c.responsavelId !== undefined) {
        sets.push('responsavel_id = :responsavelId');
        binds.responsavelId = c.responsavelId;
      }
      const r = await this.cx.execute(
        `UPDATE lancamento SET ${sets.join(', ')}
         WHERE usuario_id = :usuarioId AND id IN (${nomes.join(', ')})`,
        binds,
      );
      total += r.rowsAffected ?? 0;
    }
    return total;
  }

  async atualizarParcela(
    id: number,
    d: { valor: Centavos; responsavelId: number; categoriaId: number | null },
  ): Promise<void> {
    await this.cx.execute(
      // RN-LAN-08: valor novo desfaz a conferência (o item da fatura é desvinculado pelo caso de uso).
      `UPDATE lancamento SET
         conferido = CASE WHEN valor <> ${VALOR_EM_REAIS} THEN 0 ELSE conferido END,
         conferido_em = CASE WHEN valor <> ${VALOR_EM_REAIS} THEN NULL ELSE conferido_em END,
         valor = ${VALOR_EM_REAIS}, responsavel_id = :responsavelId,
         categoria_id = :categoriaId, atualizado_em = SYSTIMESTAMP
       WHERE id = :id AND usuario_id = :usuarioId`,
      {
        valor: d.valor,
        responsavelId: d.responsavelId,
        categoriaId: d.categoriaId,
        id,
        usuarioId: this.usuarioId,
      },
    );
  }

  async excluirVarios(ids: number[]): Promise<void> {
    // IN (...) aceita no máximo 1000 itens no Oracle: apaga em blocos.
    for (let i = 0; i < ids.length; i += 1000) {
      const bloco = ids.slice(i, i + 1000);
      const binds: Record<string, number> = { usuarioId: this.usuarioId };
      const nomes = bloco.map((id, j) => {
        binds[`id${j}`] = id;
        return `:id${j}`;
      });
      await this.cx.execute(
        `DELETE FROM lancamento WHERE usuario_id = :usuarioId AND id IN (${nomes.join(', ')})`,
        binds,
      );
    }
  }

  async daParcelamento(parcelamentoId: number): Promise<LancamentoVisao[]> {
    const r = await this.cx.execute<LinhaVisao>(
      `SELECT ${COLUNAS_VISAO} ${JUNCOES}
       WHERE l.parcelamento_id = :parcelamentoId AND l.usuario_id = :usuarioId
       ORDER BY l.parcela_numero, l.id`,
      { parcelamentoId, usuarioId: this.usuarioId },
    );
    return (r.rows ?? []).map(paraVisao);
  }

  async listarDaCompetencia(c: Competencia): Promise<LancamentoVisao[]> {
    const spec = deFiltro(this.usuarioId, { competencia: c });
    const r = await this.cx.execute<LinhaVisao>(
      `SELECT ${COLUNAS_VISAO} ${JUNCOES}
       WHERE ${spec.sql}
       ORDER BY l.data_lancamento, l.id`,
      spec.binds as never,
    );
    return (r.rows ?? []).map(paraVisao);
  }

  async excluir(id: number): Promise<void> {
    await this.cx.execute('DELETE FROM lancamento WHERE id = :id AND usuario_id = :usuarioId', {
      id,
      usuarioId: this.usuarioId,
    });
  }

  async buscarDuplicados(c: {
    data: DataCivil;
    valor: Centavos;
    estabelecimentoNormalizado: string;
    excetoId?: number;
  }): Promise<LancamentoVisao[]> {
    const r = await this.cx.execute<LinhaVisao>(
      `SELECT ${COLUNAS_VISAO} ${JUNCOES}
       WHERE l.usuario_id = :usuarioId
         AND l.data_lancamento = TO_DATE(:data, 'YYYY-MM-DD')
         AND l.valor = ${VALOR_EM_REAIS}
         AND l.estabelecimento_normalizado = :estabNorm
         AND (:excetoId IS NULL OR l.id <> :excetoId)
       ORDER BY l.criado_em DESC, l.id DESC
       FETCH FIRST 3 ROWS ONLY`,
      {
        usuarioId: this.usuarioId,
        data: c.data,
        valor: c.valor,
        estabNorm: c.estabelecimentoNormalizado,
        excetoId: c.excetoId ?? null,
      },
    );
    return (r.rows ?? []).map(paraVisao);
  }

  async listar(
    f: FiltroLancamentos,
    p: { pagina: number; tamanho: number },
  ): Promise<{ itens: LancamentoVisao[]; total: number; saidas: Centavos; entradas: Centavos }> {
    const spec = deFiltro(this.usuarioId, f);
    const tot = await this.cx.execute<{ TOTAL: number; SAIDAS: number | null; ENTRADAS: number | null }>(
      `SELECT COUNT(*) AS total,
         SUM(CASE WHEN l.tipo IN ('DESPESA', 'APORTE_RESERVA') THEN l.valor END) AS saidas,
         SUM(CASE WHEN l.tipo IN ('RECEITA', 'ESTORNO') THEN l.valor END) AS entradas
       FROM lancamento l WHERE ${spec.sql}`,
      spec.binds as never,
    );
    const t = tot.rows?.[0];
    const r = await this.cx.execute<LinhaVisao>(
      `SELECT ${COLUNAS_VISAO} ${JUNCOES}
       WHERE ${spec.sql}
       ORDER BY l.data_lancamento DESC, l.id DESC
       OFFSET :inicio ROWS FETCH NEXT :tamanho ROWS ONLY`,
      { ...spec.binds, inicio: (p.pagina - 1) * p.tamanho, tamanho: p.tamanho } as never,
    );
    return {
      itens: (r.rows ?? []).map(paraVisao),
      total: t?.TOTAL ?? 0,
      saidas: deDecimalOracle(t?.SAIDAS ?? 0),
      entradas: deDecimalOracle(t?.ENTRADAS ?? 0),
    };
  }

  async sugerir(prefixoNormalizado: string, limite: number): Promise<SugestaoEstabelecimento[]> {
    const r = await this.cx.execute<{
      ESTABELECIMENTO: string;
      TIPO: TipoLancamento;
      MEIO_ID: number | null;
      RESPONSAVEL_ID: number | null;
      CATEGORIA_ID: number | null;
    }>(
      `SELECT x.estabelecimento, x.tipo, m.id AS meio_id, r.id AS responsavel_id, c.id AS categoria_id
       FROM (
         SELECT l.estabelecimento, l.tipo, l.meio_pagamento_id, l.responsavel_id, l.categoria_id,
                l.criado_em, l.id,
                -- Último lançado (criado_em), não a data do lançamento: retroativos contam como recentes.
                ROW_NUMBER() OVER (PARTITION BY l.estabelecimento_normalizado
                                   ORDER BY l.criado_em DESC, l.id DESC) AS rn
         FROM lancamento l
         WHERE l.usuario_id = :usuarioId
           AND l.estabelecimento_normalizado LIKE :prefixo || '%' ESCAPE '\\'
       ) x
       LEFT JOIN meio_pagamento m ON m.id = x.meio_pagamento_id AND m.usuario_id = :usuarioId AND m.ativo = 1
       LEFT JOIN responsavel r ON r.id = x.responsavel_id AND r.usuario_id = :usuarioId AND r.ativo = 1
       LEFT JOIN categoria c ON c.id = x.categoria_id AND c.usuario_id = :usuarioId AND c.ativa = 1
       WHERE x.rn = 1
       ORDER BY x.criado_em DESC, x.id DESC
       FETCH FIRST :limite ROWS ONLY`,
      { usuarioId: this.usuarioId, prefixo: escaparLike(prefixoNormalizado), limite },
    );
    return (r.rows ?? []).map((l) => ({
      estabelecimento: l.ESTABELECIMENTO,
      tipo: l.TIPO,
      meioPagamentoId: l.MEIO_ID,
      responsavelId: l.RESPONSAVEL_ID,
      categoriaId: l.CATEGORIA_ID,
    }));
  }

  async ultimoMeioAtivoUsado(): Promise<number | null> {
    const spec = porUsuario(this.usuarioId);
    const r = await this.cx.execute<{ MEIO_ID: number }>(
      `SELECT m.id AS meio_id
       FROM lancamento l
       JOIN meio_pagamento m ON m.id = l.meio_pagamento_id AND m.usuario_id = l.usuario_id AND m.ativo = 1
       WHERE ${spec.sql}
       ORDER BY l.criado_em DESC, l.id DESC
       FETCH FIRST 1 ROWS ONLY`,
      spec.binds as never,
    );
    return r.rows?.[0]?.MEIO_ID ?? null;
  }
}
