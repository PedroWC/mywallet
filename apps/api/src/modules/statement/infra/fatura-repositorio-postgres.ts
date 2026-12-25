import type { Conexao } from '../../../infra/postgres/conexao';
import { ehViolacaoDoIndice } from '../../../infra/postgres/erros-postgres';
import { comPontoDeSalvamento, consultar, executar } from '../../../infra/postgres/linhas';
import { Competencia, deDecimal, falha, ok, type Result } from '../../../shared-kernel';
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
  id: number;
  meio_pagamento_id: number;
  competencia: string;
  data_fechamento: string | null;
  data_vencimento: string | null;
  total_fatura: string;
  status: StatusFatura;
  hash_arquivo: string;
  diferenca_extracao: string;
  nota_fechamento: string | null;
  importada_em: Date;
  fechada_em: Date | null;
};

type LinhaItem = {
  id: number;
  ordem: number;
  data_item: string;
  descricao_original: string;
  descricao_normalizada: string;
  valor: string;
  parcela_numero: number | null;
  parcela_total: number | null;
  categoria_item: CategoriaItem;
  lancamento_id: number | null;
  status: StatusItem;
  pontuacao: string | null;
  decisao_usuario: boolean;
  nota: string | null;
};

const COLUNAS_FATURA = `f.id, f.meio_pagamento_id, to_char(f.competencia, 'YYYY-MM') AS competencia,
    to_char(f.data_fechamento, 'YYYY-MM-DD') AS data_fechamento,
    to_char(f.data_vencimento, 'YYYY-MM-DD') AS data_vencimento, f.total_fatura, f.status, f.hash_arquivo,
    f.diferenca_extracao, f.nota_fechamento, f.importada_em, f.fechada_em`;

const INDICE_HASH = 'UQ_FATURA_HASH';
const INDICE_COMPETENCIA = 'UQ_FATURA_COMPETENCIA';

/** Limites das colunas em caracteres (do esquema). */
const MAX_DESCRICAO = 300;
const MAX_NOTA = 300;

const cortar = (t: string, max: number) => Array.from(t).slice(0, max).join('');

function paraFatura(l: LinhaFatura): Fatura {
  const c = Competencia.parse(l.competencia);
  if (!c.ok) throw new RangeError('Competência da fatura inválida');
  return {
    id: l.id,
    meioPagamentoId: l.meio_pagamento_id,
    competencia: c.valor,
    dataFechamento: l.data_fechamento,
    dataVencimento: l.data_vencimento,
    totalFatura: deDecimal(l.total_fatura),
    status: l.status,
    hashArquivo: l.hash_arquivo,
    diferencaExtracao: deDecimal(l.diferenca_extracao),
    notaFechamento: l.nota_fechamento,
    importadaEm: l.importada_em,
    fechadaEm: l.fechada_em,
  };
}

function paraItem(l: LinhaItem): FaturaItem {
  return {
    id: l.id,
    ordem: l.ordem,
    data: l.data_item,
    descricaoOriginal: l.descricao_original,
    descricaoNormalizada: l.descricao_normalizada,
    valor: deDecimal(l.valor),
    parcelaNumero: l.parcela_numero,
    parcelaTotal: l.parcela_total,
    categoria: l.categoria_item,
    lancamentoId: l.lancamento_id,
    status: l.status,
    pontuacao: l.pontuacao === null ? null : Number(l.pontuacao),
    decisaoUsuario: l.decisao_usuario,
    nota: l.nota,
  };
}

/**
 * `fatura` e `fatura_item` do usuário (RN-FAT-01/02/18, RN-ISO-01). `agora` dá os instantes de
 * `importada_em` e `fechada_em` (relógio da aplicação). `metodo_extracao` é sempre `PARSER` (sem LLM nesta fase).
 */
export class FaturaRepositorioPostgres implements RepositorioFaturas {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
    private readonly agora: () => Date,
  ) {}

  async buscarPorHash(hash: string): Promise<{ id: number; importadaEm: Date } | null> {
    const [l] = await consultar<{ id: number; importada_em: Date }>(
      this.cx,
      'SELECT id, importada_em FROM fatura WHERE usuario_id = $1 AND hash_arquivo = $2',
      [this.usuarioId, hash],
    );
    return l ? { id: l.id, importadaEm: l.importada_em } : null;
  }

  async buscarPorCompetencia(
    meioId: number,
    c: Competencia,
  ): Promise<{ id: number; status: StatusFatura } | null> {
    const [l] = await consultar<{ id: number; status: StatusFatura }>(
      this.cx,
      `SELECT id, status FROM fatura
        WHERE usuario_id = $1 AND meio_pagamento_id = $2 AND competencia = to_date($3, 'YYYY-MM-DD')`,
      [this.usuarioId, meioId, c.primeiroDia()],
    );
    return l ? { id: l.id, status: l.status } : null;
  }

  buscar(id: number): Promise<Fatura | null> {
    return this.lerUma(id, '');
  }

  buscarParaAtualizar(id: number): Promise<Fatura | null> {
    return this.lerUma(id, ' FOR UPDATE');
  }

  private async lerUma(id: number, sufixo: '' | ' FOR UPDATE'): Promise<Fatura | null> {
    const [l] = await consultar<LinhaFatura>(
      this.cx,
      `SELECT ${COLUNAS_FATURA} FROM fatura f WHERE f.id = $1 AND f.usuario_id = $2${sufixo}`,
      [id, this.usuarioId],
    );
    return l ? paraFatura(l) : null;
  }

  async listar(): Promise<FaturaListada[]> {
    const r = await consultar<LinhaFatura & { meio_nome: string; pendencias: number }>(
      this.cx,
      `SELECT ${COLUNAS_FATURA}, m.nome AS meio_nome,
         (SELECT COUNT(*) FROM fatura_item fi
           WHERE fi.usuario_id = f.usuario_id AND fi.fatura_id = f.id AND fi.status = ANY($2::text[])) AS pendencias
       FROM fatura f
       JOIN meio_pagamento m ON m.id = f.meio_pagamento_id AND m.usuario_id = f.usuario_id
       WHERE f.usuario_id = $1
       ORDER BY f.competencia DESC, m.nome, f.id`,
      [this.usuarioId, [...STATUS_PENDENTES]],
    );
    return r.map((l) => ({ ...paraFatura(l), meioNome: l.meio_nome, pendencias: l.pendencias }));
  }

  async criar(d: NovaFatura): Promise<Result<number>> {
    try {
      const [l] = await comPontoDeSalvamento(this.cx, () =>
        consultar<{ id: number }>(
          this.cx,
          `INSERT INTO fatura (usuario_id, meio_pagamento_id, competencia, data_fechamento, data_vencimento,
             total_fatura, status, metodo_extracao, hash_arquivo, diferenca_extracao, importada_em)
           VALUES ($1, $2, to_date($3, 'YYYY-MM-DD'), to_date($4, 'YYYY-MM-DD'),
             to_date($5, 'YYYY-MM-DD'), ($6::numeric / 100), 'EM_CONFERENCIA', 'PARSER', $7,
             ($8::numeric / 100), $9)
           RETURNING id`,
          [
            this.usuarioId,
            d.meioPagamentoId,
            d.competencia.primeiroDia(),
            d.dataFechamento,
            d.dataVencimento,
            d.totalFatura,
            d.hashArquivo,
            d.diferencaExtracao,
            this.agora(),
          ],
        ),
      );
      return ok((l as { id: number }).id);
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
      await comPontoDeSalvamento(this.cx, () =>
        executar(
          this.cx,
          `UPDATE fatura SET total_fatura = ($1::numeric / 100), data_fechamento = to_date($2, 'YYYY-MM-DD'),
             data_vencimento = to_date($3, 'YYYY-MM-DD'), hash_arquivo = $4,
             diferenca_extracao = ($5::numeric / 100), importada_em = $6
           WHERE id = $7 AND usuario_id = $8`,
          [
            d.totalFatura,
            d.dataFechamento,
            d.dataVencimento,
            d.hashArquivo,
            d.diferencaExtracao,
            this.agora(),
            id,
            this.usuarioId,
          ],
        ),
      );
    } catch (e) {
      if (!ehViolacaoDoIndice(e, INDICE_HASH)) throw e;
      const porHash = await this.buscarPorHash(d.hashArquivo);
      return falha(faturaJaImportada(porHash?.id ?? 0, ''));
    }
    return ok(undefined);
  }

  async excluir(id: number): Promise<void> {
    await executar(this.cx, 'DELETE FROM fatura WHERE id = $1 AND usuario_id = $2', [id, this.usuarioId]);
  }

  async removerItens(faturaId: number): Promise<number[]> {
    // Só os itens CONFERIDO marcaram o lançamento (RN-FAT-14); o chamador os desmarca. Sugestões
    // PROVAVEL/DIVERGENTE ficam de fora para não apagar um `conferido` vindo da planilha.
    const r = await consultar<{ lancamento_id: number }>(
      this.cx,
      `SELECT lancamento_id FROM fatura_item
        WHERE usuario_id = $1 AND fatura_id = $2 AND lancamento_id IS NOT NULL AND status = 'CONFERIDO'`,
      [this.usuarioId, faturaId],
    );
    await executar(this.cx, 'DELETE FROM fatura_item WHERE usuario_id = $1 AND fatura_id = $2', [
      this.usuarioId,
      faturaId,
    ]);
    return r.map((l) => l.lancamento_id);
  }

  async inserirItens(faturaId: number, itens: Omit<FaturaItem, 'id'>[]): Promise<void> {
    if (itens.length === 0) return;
    const coluna = <T>(f: (i: Omit<FaturaItem, 'id'>) => T): T[] => itens.map(f);
    // A fatura precisa ser do usuário: o INSERT … SELECT não grava nada para fatura alheia.
    await executar(
      this.cx,
      `INSERT INTO fatura_item (usuario_id, fatura_id, ordem, data_item, descricao_original,
         descricao_normalizada, valor, parcela_numero, parcela_total, categoria_item, lancamento_id, status,
         pontuacao, decisao_usuario, nota)
       SELECT $1::integer, f.id, t.ordem, to_date(t.data, 'YYYY-MM-DD'), t.original, t.normalizada,
         (t.valor / 100), t.parcela_numero, t.parcela_total, t.categoria, t.lancamento_id, t.status,
         t.pontuacao, t.decisao, t.nota
         FROM fatura f
         CROSS JOIN unnest($3::int[], $4::text[], $5::text[], $6::text[], $7::numeric[], $8::int[],
           $9::int[], $10::text[], $11::int[], $12::text[], $13::numeric[], $14::boolean[], $15::text[])
           AS t(ordem, data, original, normalizada, valor, parcela_numero, parcela_total, categoria,
             lancamento_id, status, pontuacao, decisao, nota)
        WHERE f.id = $2 AND f.usuario_id = $1`,
      [
        this.usuarioId,
        faturaId,
        coluna((i) => i.ordem),
        coluna((i) => i.data),
        coluna((i) => cortar(i.descricaoOriginal, MAX_DESCRICAO)),
        coluna((i) => cortar(i.descricaoNormalizada, MAX_DESCRICAO)),
        coluna((i) => i.valor),
        coluna((i) => i.parcelaNumero),
        coluna((i) => i.parcelaTotal),
        coluna((i) => i.categoria),
        coluna((i) => i.lancamentoId),
        coluna((i) => i.status),
        coluna((i) => i.pontuacao),
        coluna((i) => i.decisaoUsuario),
        coluna((i) => (i.nota === null ? null : cortar(i.nota, MAX_NOTA))),
      ],
    );
  }

  async itens(faturaId: number): Promise<FaturaItem[]> {
    const r = await consultar<LinhaItem>(
      this.cx,
      `SELECT id, ordem, to_char(data_item, 'YYYY-MM-DD') AS data_item, descricao_original,
         descricao_normalizada, valor, parcela_numero, parcela_total, categoria_item, lancamento_id, status,
         pontuacao, decisao_usuario, nota
       FROM fatura_item WHERE usuario_id = $1 AND fatura_id = $2 ORDER BY ordem`,
      [this.usuarioId, faturaId],
    );
    return r.map(paraItem);
  }

  async atualizarItens(m: AtualizacaoItem[]): Promise<void> {
    if (m.length === 0) return;
    // Primeiro solta os vínculos do lote: uma troca de lançamentos entre itens violaria uq_fi_lancamento.
    await executar(
      this.cx,
      'UPDATE fatura_item SET lancamento_id = NULL WHERE usuario_id = $1 AND id = ANY($2::int[])',
      [this.usuarioId, m.map((x) => x.id)],
    );
    await executar(
      this.cx,
      `UPDATE fatura_item fi SET status = t.status, lancamento_id = t.lancamento_id,
         pontuacao = t.pontuacao, decisao_usuario = t.decisao, nota = t.nota
       FROM unnest($2::int[], $3::text[], $4::int[], $5::numeric[], $6::boolean[], $7::text[])
         AS t(id, status, lancamento_id, pontuacao, decisao, nota)
       WHERE fi.id = t.id AND fi.usuario_id = $1`,
      [
        this.usuarioId,
        m.map((x) => x.id),
        m.map((x) => x.status),
        m.map((x) => x.lancamentoId),
        m.map((x) => x.pontuacao),
        m.map((x) => x.decisaoUsuario),
        m.map((x) => (x.nota === null ? null : cortar(x.nota, MAX_NOTA))),
      ],
    );
  }

  async definirStatus(id: number, s: { status: StatusFatura; nota: string | null }): Promise<void> {
    if (s.status === 'FECHADA') {
      await executar(
        this.cx,
        `UPDATE fatura SET status = 'FECHADA', fechada_em = $1, nota_fechamento = $2
          WHERE id = $3 AND usuario_id = $4`,
        [this.agora(), s.nota, id, this.usuarioId],
      );
      return;
    }
    await executar(
      this.cx,
      `UPDATE fatura SET status = 'EM_CONFERENCIA', fechada_em = NULL WHERE id = $1 AND usuario_id = $2`,
      [id, this.usuarioId],
    );
  }

  async vinculadosEmOutrasFaturas(faturaId: number, ids: number[]): Promise<number[]> {
    const r = await consultar<{ lancamento_id: number }>(
      this.cx,
      `SELECT lancamento_id FROM fatura_item
        WHERE usuario_id = $1 AND fatura_id <> $2 AND lancamento_id = ANY($3::int[])`,
      [this.usuarioId, faturaId, ids],
    );
    return r.map((l) => l.lancamento_id);
  }

  async vinculos(): Promise<{ lancamentoId: number; faturaId: number }[]> {
    const r = await consultar<{ lancamento_id: number; fatura_id: number }>(
      this.cx,
      `SELECT lancamento_id, fatura_id FROM fatura_item
        WHERE usuario_id = $1 AND lancamento_id IS NOT NULL`,
      [this.usuarioId],
    );
    return r.map((l) => ({ lancamentoId: l.lancamento_id, faturaId: l.fatura_id }));
  }
}
