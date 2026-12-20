import type { Conexao } from '../../../infra/postgres/conexao';
import { ehFilhoExistente } from '../../../infra/postgres/erros-postgres';
import { comPontoDeSalvamento, consultar, executar, type Parametro } from '../../../infra/postgres/linhas';
import { type Centavos, Competencia, deDecimal, falha, ok, type Result } from '../../../shared-kernel';
import { recorrenciaComLancamentos } from '../domain/erros';
import type { DadosRecorrencia, Recorrencia, RecorrenciaVisao, TipoRecorrencia } from '../domain/recorrencia';
import type { RepositorioRecorrencias } from '../domain/repositorios';
import type { LancamentoCandidato, UltimoLancamentoDeFixo } from '../domain/sugestoes-fixo';

type Linha = {
  id: number;
  descricao: string;
  estabelecimento: string;
  tipo: TipoRecorrencia;
  valor_padrao: string;
  valor_variavel: boolean;
  dia_mes: number;
  meio_pagamento_id: number | null;
  responsavel_id: number;
  categoria_id: number | null;
  ativa: boolean;
  inicio_competencia: string;
  fim_competencia: string | null;
};

type LinhaVisao = Linha & {
  meio_nome: string | null;
  responsavel_nome: string;
  categoria_nome: string | null;
  categoria_grupo: string | null;
};

const COLUNAS = `r.id, r.descricao, r.estabelecimento, r.tipo, r.valor_padrao, r.valor_variavel,
  r.dia_mes, r.meio_pagamento_id, r.responsavel_id, r.categoria_id, r.ativa,
  to_char(r.inicio_competencia, 'YYYY-MM-DD') AS inicio_competencia,
  to_char(r.fim_competencia, 'YYYY-MM-DD') AS fim_competencia`;

const COLUNAS_VISAO = `${COLUNAS}, m.nome AS meio_nome, rs.nome AS responsavel_nome,
  c.nome AS categoria_nome, c.grupo_orcamento AS categoria_grupo`;

const JUNCOES = `FROM recorrencia r
  LEFT JOIN meio_pagamento m ON m.id = r.meio_pagamento_id AND m.usuario_id = r.usuario_id
  JOIN responsavel rs ON rs.id = r.responsavel_id AND rs.usuario_id = r.usuario_id
  LEFT JOIN categoria c ON c.id = r.categoria_id AND c.usuario_id = r.usuario_id`;

const paraRecorrencia = (l: Linha): Recorrencia => ({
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
  inicioCompetencia: Competencia.daData(l.inicio_competencia),
  fimCompetencia: l.fim_competencia === null ? null : Competencia.daData(l.fim_competencia),
});

const paraVisao = (l: LinhaVisao): RecorrenciaVisao => ({
  ...paraRecorrencia(l),
  meioNome: l.meio_nome,
  responsavelNome: l.responsavel_nome,
  categoriaNome: l.categoria_nome,
  categoriaGrupo: l.categoria_grupo,
});

/** Parâmetros `$1..$10` usados por `criar` e `atualizar`. */
function dadosDe(d: DadosRecorrencia): Parametro[] {
  return [
    d.descricao,
    d.estabelecimento,
    d.tipo,
    d.valorPadrao,
    d.valorVariavel,
    d.diaMes,
    d.meioPagamentoId,
    d.responsavelId,
    d.categoriaId,
    d.inicioCompetencia.primeiroDia(),
  ];
}

export class RecorrenciaRepositorioPostgres implements RepositorioRecorrencias {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async listar(): Promise<RecorrenciaVisao[]> {
    const r = await consultar<LinhaVisao>(
      this.cx,
      `SELECT ${COLUNAS_VISAO} ${JUNCOES}
       WHERE r.usuario_id = $1
       ORDER BY r.descricao, r.id`,
      [this.usuarioId],
    );
    return r.map(paraVisao);
  }

  async buscar(id: number): Promise<RecorrenciaVisao | null> {
    const [l] = await consultar<LinhaVisao>(
      this.cx,
      `SELECT ${COLUNAS_VISAO} ${JUNCOES} WHERE r.id = $1 AND r.usuario_id = $2`,
      [id, this.usuarioId],
    );
    return l ? paraVisao(l) : null;
  }

  async buscarParaAtualizar(id: number): Promise<Recorrencia | null> {
    const [l] = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM recorrencia r WHERE r.id = $1 AND r.usuario_id = $2 FOR UPDATE`,
      [id, this.usuarioId],
    );
    return l ? paraRecorrencia(l) : null;
  }

  async criar(d: DadosRecorrencia): Promise<number> {
    const [l] = await consultar<{ id: number }>(
      this.cx,
      `INSERT INTO recorrencia (descricao, estabelecimento, tipo, valor_padrao, valor_variavel,
         dia_mes, meio_pagamento_id, responsavel_id, categoria_id, inicio_competencia, usuario_id)
       VALUES ($1, $2, $3, ($4::numeric / 100), $5, $6, $7, $8, $9, to_date($10, 'YYYY-MM-DD'), $11)
       RETURNING id`,
      [...dadosDe(d), this.usuarioId],
    );
    return (l as { id: number }).id;
  }

  async atualizar(id: number, d: DadosRecorrencia): Promise<void> {
    await executar(
      this.cx,
      `UPDATE recorrencia SET descricao = $1, estabelecimento = $2, tipo = $3,
         valor_padrao = ($4::numeric / 100), valor_variavel = $5, dia_mes = $6,
         meio_pagamento_id = $7, responsavel_id = $8, categoria_id = $9,
         inicio_competencia = to_date($10, 'YYYY-MM-DD'), atualizado_em = now()
       WHERE id = $11 AND usuario_id = $12`,
      [...dadosDe(d), id, this.usuarioId],
    );
  }

  async definirAtiva(id: number, ativa: boolean): Promise<void> {
    await executar(
      this.cx,
      'UPDATE recorrencia SET ativa = $1, atualizado_em = now() WHERE id = $2 AND usuario_id = $3',
      [ativa, id, this.usuarioId],
    );
  }

  async encerrar(id: number, fim: Competencia): Promise<void> {
    await executar(
      this.cx,
      `UPDATE recorrencia SET fim_competencia = to_date($1, 'YYYY-MM-DD'), atualizado_em = now()
       WHERE id = $2 AND usuario_id = $3`,
      [fim.primeiroDia(), id, this.usuarioId],
    );
  }

  async excluir(id: number): Promise<Result<void>> {
    try {
      await comPontoDeSalvamento(this.cx, () =>
        executar(this.cx, 'DELETE FROM recorrencia WHERE id = $1 AND usuario_id = $2', [id, this.usuarioId]),
      );
      return ok(undefined);
    } catch (e) {
      if (ehFilhoExistente(e)) return falha(recorrenciaComLancamentos());
      throw e;
    }
  }

  async aplicaveis(c: Competencia): Promise<Recorrencia[]> {
    // Ordem por id: gerações simultâneas travam as mesmas linhas na mesma ordem (sem deadlock).
    const r = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM recorrencia r
       WHERE r.usuario_id = $1 AND r.ativa
         AND r.inicio_competencia <= to_date($2, 'YYYY-MM-DD')
         AND (r.fim_competencia IS NULL OR r.fim_competencia >= to_date($2, 'YYYY-MM-DD'))
       ORDER BY r.id`,
      [this.usuarioId, c.primeiroDia()],
    );
    return r.map(paraRecorrencia);
  }

  async geradas(c: Competencia): Promise<Set<number>> {
    const r = await consultar<{ recorrencia_id: number }>(
      this.cx,
      `SELECT DISTINCT l.recorrencia_id FROM lancamento l
       WHERE l.usuario_id = $1 AND l.recorrencia_id IS NOT NULL
         AND l.competencia = to_date($2, 'YYYY-MM-DD')`,
      [this.usuarioId, c.primeiroDia()],
    );
    return new Set(r.map((l) => l.recorrencia_id));
  }

  async valoresAnteriores(c: Competencia): Promise<Map<number, Centavos>> {
    const r = await consultar<{ recorrencia_id: number; valor: string }>(
      this.cx,
      `SELECT x.recorrencia_id, x.valor FROM (
         SELECT l.recorrencia_id, l.valor,
                ROW_NUMBER() OVER (PARTITION BY l.recorrencia_id
                                   ORDER BY l.competencia DESC, l.id DESC) AS rn
         FROM lancamento l
         JOIN recorrencia r ON r.id = l.recorrencia_id AND r.usuario_id = l.usuario_id
         WHERE l.usuario_id = $1 AND r.valor_variavel
           AND l.competencia < to_date($2, 'YYYY-MM-DD')
       ) x WHERE x.rn = 1`,
      [this.usuarioId, c.primeiroDia()],
    );
    return new Map(r.map((l) => [l.recorrencia_id, deDecimal(l.valor)]));
  }

  async candidatosASugestao(desde: Competencia): Promise<LancamentoCandidato[]> {
    const r = await consultar<{
      estabelecimento_normalizado: string;
      estabelecimento: string;
      competencia: string;
      valor: string;
      categoria_id: number | null;
      meio_pagamento_id: number;
      responsavel_id: number;
      dia: number;
    }>(
      this.cx,
      `SELECT l.estabelecimento_normalizado, l.estabelecimento,
              to_char(l.competencia, 'YYYY-MM-DD') AS competencia, l.valor, l.categoria_id,
              l.meio_pagamento_id, l.responsavel_id, EXTRACT(DAY FROM l.data_lancamento)::int AS dia
       FROM lancamento l
       WHERE l.usuario_id = $1 AND l.tipo = 'DESPESA'
         AND l.recorrencia_id IS NULL AND l.parcelamento_id IS NULL
         AND l.competencia >= to_date($2, 'YYYY-MM-DD')
         AND l.estabelecimento_normalizado <> ''
       ORDER BY l.competencia, l.id`,
      [this.usuarioId, desde.primeiroDia()],
    );
    return r.map((l) => ({
      estabelecimentoNormalizado: l.estabelecimento_normalizado,
      estabelecimento: l.estabelecimento,
      competencia: Competencia.daData(l.competencia),
      valor: deDecimal(l.valor),
      categoriaId: l.categoria_id,
      meioPagamentoId: l.meio_pagamento_id,
      responsavelId: l.responsavel_id,
      dia: Number(l.dia),
    }));
  }

  async ultimosDeFixosAtivos(): Promise<UltimoLancamentoDeFixo[]> {
    const r = await consultar<{ recorrencia_id: number; competencia: string; valor: string }>(
      this.cx,
      `SELECT x.recorrencia_id, to_char(x.competencia, 'YYYY-MM-DD') AS competencia, x.valor FROM (
         SELECT l.recorrencia_id, l.competencia, l.valor,
                ROW_NUMBER() OVER (PARTITION BY l.recorrencia_id
                                   ORDER BY l.competencia DESC, l.id DESC) AS rn
         FROM lancamento l
         JOIN recorrencia r ON r.id = l.recorrencia_id AND r.usuario_id = l.usuario_id
         WHERE l.usuario_id = $1 AND r.ativa AND r.tipo = 'DESPESA'
       ) x WHERE x.rn <= 2`,
      [this.usuarioId],
    );
    return r.map((l) => ({
      recorrenciaId: l.recorrencia_id,
      competencia: Competencia.daData(l.competencia),
      valor: deDecimal(l.valor),
    }));
  }
}
