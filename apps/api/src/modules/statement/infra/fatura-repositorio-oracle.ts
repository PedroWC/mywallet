import oracledb from 'oracledb';
import type { Conexao } from '../../../infra/oracle/conexao';
import { ehViolacaoDoIndice } from '../../../infra/oracle/erros-oracle';
import { Competencia, deDecimalOracle, falha, ok, type Result } from '../../../shared-kernel';
import {
  type AtualizacaoItem,
  type CabecalhoFatura,
  type CategoriaItem,
  type Fatura,
  type FaturaItem,
  type FaturaListada,
  faturaExistente,
  faturaJaImportada,
  type NovaFatura,
  type RepositorioFaturas,
  STATUS_PENDENTES,
  type StatusFatura,
  type StatusItem,
} from '../domain';

type LinhaFatura = {
  ID: number;
  MEIO_PAGAMENTO_ID: number;
  COMPETENCIA: string;
  DATA_FECHAMENTO: string | null;
  DATA_VENCIMENTO: string | null;
  TOTAL_FATURA: number;
  STATUS: StatusFatura;
  HASH_ARQUIVO: string;
  DIFERENCA_EXTRACAO: number;
  NOTA_FECHAMENTO: string | null;
  IMPORTADA_EM: Date;
  FECHADA_EM: Date | null;
};

type LinhaItem = {
  ID: number;
  ORDEM: number;
  DATA_ITEM: string;
  DESCRICAO_ORIGINAL: string;
  DESCRICAO_NORMALIZADA: string;
  VALOR: number;
  PARCELA_NUMERO: number | null;
  PARCELA_TOTAL: number | null;
  CATEGORIA_ITEM: CategoriaItem;
  LANCAMENTO_ID: number | null;
  STATUS: StatusItem;
  PONTUACAO: number | null;
  DECISAO_USUARIO: number;
  NOTA: string | null;
};

const COLUNAS_FATURA = `f.id, f.meio_pagamento_id, TO_CHAR(f.competencia, 'YYYY-MM') AS competencia,
    TO_CHAR(f.data_fechamento, 'YYYY-MM-DD') AS data_fechamento,
    TO_CHAR(f.data_vencimento, 'YYYY-MM-DD') AS data_vencimento, f.total_fatura, f.status, f.hash_arquivo,
    f.diferenca_extracao, f.nota_fechamento, f.importada_em, f.fechada_em`;

const INDICE_HASH = 'UQ_FATURA_HASH';
const INDICE_COMPETENCIA = 'UQ_FATURA_COMPETENCIA';
const LOTE_BINDS = 500;

/** Limites das colunas em caracteres (migração 006). */
const MAX_DESCRICAO = 300;
const MAX_NOTA = 300;

const cortar = (t: string, max: number) => Array.from(t).slice(0, max).join('');

function paraFatura(l: LinhaFatura): Fatura {
  const c = Competencia.parse(l.COMPETENCIA);
  if (!c.ok) throw new RangeError('Competência da fatura inválida');
  return {
    id: l.ID,
    meioPagamentoId: l.MEIO_PAGAMENTO_ID,
    competencia: c.valor,
    dataFechamento: l.DATA_FECHAMENTO,
    dataVencimento: l.DATA_VENCIMENTO,
    totalFatura: deDecimalOracle(l.TOTAL_FATURA),
    status: l.STATUS,
    hashArquivo: l.HASH_ARQUIVO,
    diferencaExtracao: deDecimalOracle(l.DIFERENCA_EXTRACAO),
    notaFechamento: l.NOTA_FECHAMENTO,
    importadaEm: l.IMPORTADA_EM,
    fechadaEm: l.FECHADA_EM,
  };
}

function paraItem(l: LinhaItem): FaturaItem {
  return {
    id: l.ID,
    ordem: l.ORDEM,
    data: l.DATA_ITEM,
    descricaoOriginal: l.DESCRICAO_ORIGINAL,
    descricaoNormalizada: l.DESCRICAO_NORMALIZADA,
    valor: deDecimalOracle(l.VALOR),
    parcelaNumero: l.PARCELA_NUMERO,
    parcelaTotal: l.PARCELA_TOTAL,
    categoria: l.CATEGORIA_ITEM,
    lancamentoId: l.LANCAMENTO_ID,
    status: l.STATUS,
    pontuacao: l.PONTUACAO,
    decisaoUsuario: l.DECISAO_USUARIO === 1,
    nota: l.NOTA,
  };
}

const texto = (maxSize: number) => ({ type: oracledb.STRING, maxSize });
const numero = { type: oracledb.NUMBER };
const BIND_DEFS_ITEM = {
  usuarioId: numero,
  faturaId: numero,
  ordem: numero,
  data: texto(10),
  // maxSize em bytes: até 4 por caractere em UTF-8.
  descOriginal: texto(MAX_DESCRICAO * 4),
  descNormalizada: texto(MAX_DESCRICAO * 4),
  valor: numero,
  parcelaNumero: numero,
  parcelaTotal: numero,
  categoria: texto(10),
  lancamentoId: numero,
  status: texto(15),
  pontuacao: numero,
  decisao: numero,
  nota: texto(MAX_NOTA * 4),
};

/**
 * `fatura` e `fatura_item` do usuário (RN-FAT-01/02/18, RN-ISO-01). `agora` dá os instantes de
 * `importada_em` e `fechada_em` (relógio da aplicação). `metodo_extracao` é sempre `PARSER` (sem LLM nesta fase).
 */
export class FaturaRepositorioOracle implements RepositorioFaturas {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
    private readonly agora: () => Date,
  ) {}

  async buscarPorHash(hash: string): Promise<{ id: number; importadaEm: Date } | null> {
    const r = await this.cx.execute<{ ID: number; IMPORTADA_EM: Date }>(
      `SELECT id, importada_em FROM fatura WHERE usuario_id = :usuarioId AND hash_arquivo = :hash`,
      { usuarioId: this.usuarioId, hash },
    );
    const l = r.rows?.[0];
    return l ? { id: l.ID, importadaEm: l.IMPORTADA_EM } : null;
  }

  async buscarPorCompetencia(
    meioId: number,
    c: Competencia,
  ): Promise<{ id: number; status: StatusFatura } | null> {
    const r = await this.cx.execute<{ ID: number; STATUS: StatusFatura }>(
      `SELECT id, status FROM fatura
        WHERE usuario_id = :usuarioId AND meio_pagamento_id = :meioId
          AND competencia = TO_DATE(:comp, 'YYYY-MM-DD')`,
      { usuarioId: this.usuarioId, meioId, comp: c.primeiroDia() },
    );
    const l = r.rows?.[0];
    return l ? { id: l.ID, status: l.STATUS } : null;
  }

  buscar(id: number): Promise<Fatura | null> {
    return this.lerUma(id, '');
  }

  buscarParaAtualizar(id: number): Promise<Fatura | null> {
    return this.lerUma(id, ' FOR UPDATE');
  }

  private async lerUma(id: number, sufixo: string): Promise<Fatura | null> {
    const r = await this.cx.execute<LinhaFatura>(
      `SELECT ${COLUNAS_FATURA} FROM fatura f WHERE f.id = :id AND f.usuario_id = :usuarioId${sufixo}`,
      { id, usuarioId: this.usuarioId },
    );
    const l = r.rows?.[0];
    return l ? paraFatura(l) : null;
  }

  async listar(): Promise<FaturaListada[]> {
    const binds: Record<string, string | number> = { usuarioId: this.usuarioId };
    const pendentes = STATUS_PENDENTES.map((s, i) => {
      binds[`p${i}`] = s;
      return `:p${i}`;
    }).join(', ');
    const r = await this.cx.execute<LinhaFatura & { MEIO_NOME: string; PENDENCIAS: number }>(
      `SELECT ${COLUNAS_FATURA}, m.nome AS meio_nome,
         (SELECT COUNT(*) FROM fatura_item fi
           WHERE fi.usuario_id = f.usuario_id AND fi.fatura_id = f.id AND fi.status IN (${pendentes})) AS pendencias
       FROM fatura f
       JOIN meio_pagamento m ON m.id = f.meio_pagamento_id AND m.usuario_id = f.usuario_id
       WHERE f.usuario_id = :usuarioId
       ORDER BY f.competencia DESC, m.nome, f.id`,
      binds,
    );
    return (r.rows ?? []).map((l) => ({ ...paraFatura(l), meioNome: l.MEIO_NOME, pendencias: l.PENDENCIAS }));
  }

  async criar(d: NovaFatura): Promise<Result<number>> {
    try {
      const r = await this.cx.execute(
        `INSERT INTO fatura (usuario_id, meio_pagamento_id, competencia, data_fechamento, data_vencimento,
           total_fatura, status, metodo_extracao, hash_arquivo, diferenca_extracao, importada_em)
         VALUES (:usuarioId, :meioId, TO_DATE(:comp, 'YYYY-MM-DD'), TO_DATE(:fechamento, 'YYYY-MM-DD'),
           TO_DATE(:vencimento, 'YYYY-MM-DD'), (:total / 100), 'EM_CONFERENCIA', 'PARSER', :hash,
           (:diferenca / 100), :importadaEm)
         RETURNING id INTO :id`,
        {
          usuarioId: this.usuarioId,
          meioId: d.meioPagamentoId,
          comp: d.competencia.primeiroDia(),
          fechamento: d.dataFechamento,
          vencimento: d.dataVencimento,
          total: d.totalFatura,
          hash: d.hashArquivo,
          diferenca: d.diferencaExtracao,
          importadaEm: { val: this.agora(), type: oracledb.DB_TYPE_TIMESTAMP_TZ },
          id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
        },
      );
      return ok((r.outBinds as { id: number[] }).id[0] as number);
    } catch (e) {
      if (!ehViolacaoDoIndice(e, INDICE_HASH) && !ehViolacaoDoIndice(e, INDICE_COMPETENCIA)) throw e;
      // Corrida (Review Focus 4): a outra transação já comitou; relê para dizer qual conflito.
      const porHash = await this.buscarPorHash(d.hashArquivo);
      if (porHash) return falha(faturaJaImportada(porHash.id, ''));
      const porCompetencia = await this.buscarPorCompetencia(d.meioPagamentoId, d.competencia);
      return falha(faturaExistente(porCompetencia?.id ?? 0));
    }
  }

  async substituirCabecalho(id: number, d: CabecalhoFatura): Promise<Result<void>> {
    try {
      await this.cx.execute(
        `UPDATE fatura SET total_fatura = (:total / 100), data_fechamento = TO_DATE(:fechamento, 'YYYY-MM-DD'),
         data_vencimento = TO_DATE(:vencimento, 'YYYY-MM-DD'), hash_arquivo = :hash,
         diferenca_extracao = (:diferenca / 100), importada_em = :importadaEm
       WHERE id = :id AND usuario_id = :usuarioId`,
        {
          total: d.totalFatura,
          fechamento: d.dataFechamento,
          vencimento: d.dataVencimento,
          hash: d.hashArquivo,
          diferenca: d.diferencaExtracao,
          importadaEm: { val: this.agora(), type: oracledb.DB_TYPE_TIMESTAMP_TZ },
          id,
          usuarioId: this.usuarioId,
        },
      );
    } catch (e) {
      if (!ehViolacaoDoIndice(e, INDICE_HASH)) throw e;
      const porHash = await this.buscarPorHash(d.hashArquivo);
      return falha(faturaJaImportada(porHash?.id ?? 0, ''));
    }
    return ok(undefined);
  }

  async excluir(id: number): Promise<void> {
    await this.cx.execute(`DELETE FROM fatura WHERE id = :id AND usuario_id = :usuarioId`, {
      id,
      usuarioId: this.usuarioId,
    });
  }

  async removerItens(faturaId: number): Promise<number[]> {
    // Só os itens CONFERIDO marcaram o lançamento (RN-FAT-14); o chamador os desmarca. Sugestões
    // PROVAVEL/DIVERGENTE ficam de fora para não apagar um `conferido` vindo da planilha.
    const r = await this.cx.execute<{ LANCAMENTO_ID: number }>(
      `SELECT lancamento_id FROM fatura_item
        WHERE usuario_id = :usuarioId AND fatura_id = :faturaId AND lancamento_id IS NOT NULL
          AND status = 'CONFERIDO'`,
      { usuarioId: this.usuarioId, faturaId },
    );
    await this.cx.execute(`DELETE FROM fatura_item WHERE usuario_id = :usuarioId AND fatura_id = :faturaId`, {
      usuarioId: this.usuarioId,
      faturaId,
    });
    return (r.rows ?? []).map((l) => l.LANCAMENTO_ID);
  }

  async inserirItens(faturaId: number, itens: Omit<FaturaItem, 'id'>[]): Promise<void> {
    if (itens.length === 0) return;
    // A fatura precisa ser do usuário: o INSERT … SELECT não grava nada para fatura alheia.
    const binds = itens.map((i) => ({
      usuarioId: this.usuarioId,
      faturaId,
      ordem: i.ordem,
      data: i.data,
      descOriginal: cortar(i.descricaoOriginal, MAX_DESCRICAO),
      descNormalizada: cortar(i.descricaoNormalizada, MAX_DESCRICAO),
      valor: i.valor,
      parcelaNumero: i.parcelaNumero,
      parcelaTotal: i.parcelaTotal,
      categoria: i.categoria,
      lancamentoId: i.lancamentoId,
      status: i.status,
      pontuacao: i.pontuacao,
      decisao: i.decisaoUsuario ? 1 : 0,
      nota: i.nota === null ? null : cortar(i.nota, MAX_NOTA),
    }));
    await this.cx.executeMany(
      `INSERT INTO fatura_item (usuario_id, fatura_id, ordem, data_item, descricao_original,
         descricao_normalizada, valor, parcela_numero, parcela_total, categoria_item, lancamento_id, status,
         pontuacao, decisao_usuario, nota)
       SELECT :usuarioId, f.id, :ordem, TO_DATE(:data, 'YYYY-MM-DD'), :descOriginal, :descNormalizada,
         (:valor / 100), :parcelaNumero, :parcelaTotal, :categoria, :lancamentoId, :status, :pontuacao,
         :decisao, :nota
         FROM fatura f WHERE f.id = :faturaId AND f.usuario_id = :usuarioId`,
      binds,
      { bindDefs: BIND_DEFS_ITEM },
    );
  }

  async itens(faturaId: number): Promise<FaturaItem[]> {
    const r = await this.cx.execute<LinhaItem>(
      `SELECT id, ordem, TO_CHAR(data_item, 'YYYY-MM-DD') AS data_item, descricao_original,
         descricao_normalizada, valor, parcela_numero, parcela_total, categoria_item, lancamento_id, status,
         pontuacao, decisao_usuario, nota
       FROM fatura_item WHERE usuario_id = :usuarioId AND fatura_id = :faturaId ORDER BY ordem`,
      { usuarioId: this.usuarioId, faturaId },
    );
    return (r.rows ?? []).map(paraItem);
  }

  async atualizarItens(m: AtualizacaoItem[]): Promise<void> {
    if (m.length === 0) return;
    // Primeiro solta os vínculos do lote: uma troca de lançamentos entre itens violaria uq_fi_lancamento.
    for (let i = 0; i < m.length; i += LOTE_BINDS) {
      const binds: Record<string, number> = { usuarioId: this.usuarioId };
      const lista = m
        .slice(i, i + LOTE_BINDS)
        .map((x, j) => {
          binds[`i${j}`] = x.id;
          return `:i${j}`;
        })
        .join(', ');
      await this.cx.execute(
        `UPDATE fatura_item SET lancamento_id = NULL WHERE usuario_id = :usuarioId AND id IN (${lista})`,
        binds,
      );
    }
    await this.cx.executeMany(
      `UPDATE fatura_item SET status = :status, lancamento_id = :lancamentoId, pontuacao = :pontuacao,
         decisao_usuario = :decisao, nota = :nota
       WHERE id = :id AND usuario_id = :usuarioId`,
      m.map((x) => ({
        status: x.status,
        lancamentoId: x.lancamentoId,
        pontuacao: x.pontuacao,
        decisao: x.decisaoUsuario ? 1 : 0,
        nota: x.nota === null ? null : cortar(x.nota, MAX_NOTA),
        id: x.id,
        usuarioId: this.usuarioId,
      })),
      {
        bindDefs: {
          status: texto(15),
          lancamentoId: numero,
          pontuacao: numero,
          decisao: numero,
          nota: texto(MAX_NOTA * 4),
          id: numero,
          usuarioId: numero,
        },
      },
    );
  }

  async definirStatus(id: number, s: { status: StatusFatura; nota: string | null }): Promise<void> {
    if (s.status === 'FECHADA') {
      await this.cx.execute(
        `UPDATE fatura SET status = 'FECHADA', fechada_em = :fechadaEm, nota_fechamento = :nota
          WHERE id = :id AND usuario_id = :usuarioId`,
        {
          fechadaEm: { val: this.agora(), type: oracledb.DB_TYPE_TIMESTAMP_TZ },
          nota: s.nota,
          id,
          usuarioId: this.usuarioId,
        },
      );
      return;
    }
    await this.cx.execute(
      `UPDATE fatura SET status = 'EM_CONFERENCIA', fechada_em = NULL WHERE id = :id AND usuario_id = :usuarioId`,
      { id, usuarioId: this.usuarioId },
    );
  }

  async vinculadosEmOutrasFaturas(faturaId: number, ids: number[]): Promise<number[]> {
    const achados: number[] = [];
    for (let i = 0; i < ids.length; i += LOTE_BINDS) {
      const binds: Record<string, number> = { usuarioId: this.usuarioId, faturaId };
      const lista = ids
        .slice(i, i + LOTE_BINDS)
        .map((id, j) => {
          binds[`l${j}`] = id;
          return `:l${j}`;
        })
        .join(', ');
      const r = await this.cx.execute<{ LANCAMENTO_ID: number }>(
        `SELECT lancamento_id FROM fatura_item
          WHERE usuario_id = :usuarioId AND fatura_id <> :faturaId AND lancamento_id IN (${lista})`,
        binds,
      );
      for (const l of r.rows ?? []) achados.push(l.LANCAMENTO_ID);
    }
    return achados;
  }
}
