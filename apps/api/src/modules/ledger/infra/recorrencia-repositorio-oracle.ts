import oracledb from 'oracledb';
import type { Conexao } from '../../../infra/oracle/conexao';
import { ehFilhoExistente } from '../../../infra/oracle/erros-oracle';
import { type Centavos, Competencia, deDecimalOracle, falha, ok, type Result } from '../../../shared-kernel';
import { recorrenciaComLancamentos } from '../domain/erros';
import type { DadosRecorrencia, Recorrencia, RecorrenciaVisao, TipoRecorrencia } from '../domain/recorrencia';
import type { RepositorioRecorrencias } from '../domain/repositorios';

type Linha = {
  ID: number;
  DESCRICAO: string;
  ESTABELECIMENTO: string;
  TIPO: TipoRecorrencia;
  VALOR_PADRAO: number;
  VALOR_VARIAVEL: number;
  DIA_MES: number;
  MEIO_PAGAMENTO_ID: number;
  RESPONSAVEL_ID: number;
  CATEGORIA_ID: number | null;
  ATIVA: number;
  INICIO_COMPETENCIA: string;
  FIM_COMPETENCIA: string | null;
};

type LinhaVisao = Linha & {
  MEIO_NOME: string;
  RESPONSAVEL_NOME: string;
  CATEGORIA_NOME: string | null;
  CATEGORIA_GRUPO: string | null;
};

const COLUNAS = `r.id, r.descricao, r.estabelecimento, r.tipo, r.valor_padrao, r.valor_variavel,
  r.dia_mes, r.meio_pagamento_id, r.responsavel_id, r.categoria_id, r.ativa,
  TO_CHAR(r.inicio_competencia, 'YYYY-MM-DD') AS inicio_competencia,
  TO_CHAR(r.fim_competencia, 'YYYY-MM-DD') AS fim_competencia`;

const COLUNAS_VISAO = `${COLUNAS}, m.nome AS meio_nome, rs.nome AS responsavel_nome,
  c.nome AS categoria_nome, c.grupo_orcamento AS categoria_grupo`;

const JUNCOES = `FROM recorrencia r
  JOIN meio_pagamento m ON m.id = r.meio_pagamento_id AND m.usuario_id = r.usuario_id
  JOIN responsavel rs ON rs.id = r.responsavel_id AND rs.usuario_id = r.usuario_id
  LEFT JOIN categoria c ON c.id = r.categoria_id AND c.usuario_id = r.usuario_id`;

const VALOR_EM_REAIS = '(:valorPadrao / 100)';

const paraRecorrencia = (l: Linha): Recorrencia => ({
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
  inicioCompetencia: Competencia.daData(l.INICIO_COMPETENCIA),
  fimCompetencia: l.FIM_COMPETENCIA === null ? null : Competencia.daData(l.FIM_COMPETENCIA),
});

const paraVisao = (l: LinhaVisao): RecorrenciaVisao => ({
  ...paraRecorrencia(l),
  meioNome: l.MEIO_NOME,
  responsavelNome: l.RESPONSAVEL_NOME,
  categoriaNome: l.CATEGORIA_NOME,
  categoriaGrupo: l.CATEGORIA_GRUPO,
});

function bindsDeDados(d: DadosRecorrencia): Record<string, unknown> {
  return {
    descricao: d.descricao,
    estabelecimento: d.estabelecimento,
    tipo: d.tipo,
    valorPadrao: d.valorPadrao,
    valorVariavel: d.valorVariavel ? 1 : 0,
    diaMes: d.diaMes,
    meioId: d.meioPagamentoId,
    responsavelId: d.responsavelId,
    categoriaId: d.categoriaId,
    inicio: d.inicioCompetencia.primeiroDia(),
  };
}

export class RecorrenciaRepositorioOracle implements RepositorioRecorrencias {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async listar(): Promise<RecorrenciaVisao[]> {
    const r = await this.cx.execute<LinhaVisao>(
      `SELECT ${COLUNAS_VISAO} ${JUNCOES}
       WHERE r.usuario_id = :usuarioId
       ORDER BY r.descricao, r.id`,
      { usuarioId: this.usuarioId },
    );
    return (r.rows ?? []).map(paraVisao);
  }

  async buscar(id: number): Promise<RecorrenciaVisao | null> {
    const r = await this.cx.execute<LinhaVisao>(
      `SELECT ${COLUNAS_VISAO} ${JUNCOES} WHERE r.id = :id AND r.usuario_id = :usuarioId`,
      { id, usuarioId: this.usuarioId },
    );
    const l = r.rows?.[0];
    return l ? paraVisao(l) : null;
  }

  async buscarParaAtualizar(id: number): Promise<Recorrencia | null> {
    const r = await this.cx.execute<Linha>(
      `SELECT ${COLUNAS} FROM recorrencia r
       WHERE r.id = :id AND r.usuario_id = :usuarioId FOR UPDATE`,
      { id, usuarioId: this.usuarioId },
    );
    const l = r.rows?.[0];
    return l ? paraRecorrencia(l) : null;
  }

  async criar(d: DadosRecorrencia): Promise<number> {
    const r = await this.cx.execute(
      `INSERT INTO recorrencia (usuario_id, descricao, estabelecimento, tipo, valor_padrao, valor_variavel,
         dia_mes, meio_pagamento_id, responsavel_id, categoria_id, inicio_competencia)
       VALUES (:usuarioId, :descricao, :estabelecimento, :tipo, ${VALOR_EM_REAIS}, :valorVariavel,
         :diaMes, :meioId, :responsavelId, :categoriaId, TO_DATE(:inicio, 'YYYY-MM-DD'))
       RETURNING id INTO :id`,
      {
        ...bindsDeDados(d),
        usuarioId: this.usuarioId,
        id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      } as never,
    );
    return (r.outBinds as { id: number[] }).id[0] as number;
  }

  async atualizar(id: number, d: DadosRecorrencia): Promise<void> {
    await this.cx.execute(
      `UPDATE recorrencia SET descricao = :descricao, estabelecimento = :estabelecimento, tipo = :tipo,
         valor_padrao = ${VALOR_EM_REAIS}, valor_variavel = :valorVariavel, dia_mes = :diaMes,
         meio_pagamento_id = :meioId, responsavel_id = :responsavelId, categoria_id = :categoriaId,
         inicio_competencia = TO_DATE(:inicio, 'YYYY-MM-DD'), atualizado_em = SYSTIMESTAMP
       WHERE id = :id AND usuario_id = :usuarioId`,
      { ...bindsDeDados(d), id, usuarioId: this.usuarioId } as never,
    );
  }

  async definirAtiva(id: number, ativa: boolean): Promise<void> {
    await this.cx.execute(
      `UPDATE recorrencia SET ativa = :ativa, atualizado_em = SYSTIMESTAMP
       WHERE id = :id AND usuario_id = :usuarioId`,
      { ativa: ativa ? 1 : 0, id, usuarioId: this.usuarioId },
    );
  }

  async encerrar(id: number, fim: Competencia): Promise<void> {
    await this.cx.execute(
      `UPDATE recorrencia SET fim_competencia = TO_DATE(:fim, 'YYYY-MM-DD'), atualizado_em = SYSTIMESTAMP
       WHERE id = :id AND usuario_id = :usuarioId`,
      { fim: fim.primeiroDia(), id, usuarioId: this.usuarioId },
    );
  }

  async excluir(id: number): Promise<Result<void>> {
    try {
      await this.cx.execute('DELETE FROM recorrencia WHERE id = :id AND usuario_id = :usuarioId', {
        id,
        usuarioId: this.usuarioId,
      });
      return ok(undefined);
    } catch (e) {
      if (ehFilhoExistente(e)) return falha(recorrenciaComLancamentos());
      throw e;
    }
  }

  async aplicaveis(c: Competencia): Promise<Recorrencia[]> {
    // Ordem por id: gerações simultâneas travam as mesmas linhas na mesma ordem (sem deadlock).
    const r = await this.cx.execute<Linha>(
      `SELECT ${COLUNAS} FROM recorrencia r
       WHERE r.usuario_id = :usuarioId AND r.ativa = 1
         AND r.inicio_competencia <= TO_DATE(:comp, 'YYYY-MM-DD')
         AND (r.fim_competencia IS NULL OR r.fim_competencia >= TO_DATE(:comp, 'YYYY-MM-DD'))
       ORDER BY r.id`,
      { usuarioId: this.usuarioId, comp: c.primeiroDia() },
    );
    return (r.rows ?? []).map(paraRecorrencia);
  }

  async geradas(c: Competencia): Promise<Set<number>> {
    const r = await this.cx.execute<{ RECORRENCIA_ID: number }>(
      `SELECT DISTINCT l.recorrencia_id FROM lancamento l
       WHERE l.usuario_id = :usuarioId AND l.recorrencia_id IS NOT NULL
         AND l.competencia = TO_DATE(:comp, 'YYYY-MM-DD')`,
      { usuarioId: this.usuarioId, comp: c.primeiroDia() },
    );
    return new Set((r.rows ?? []).map((l) => l.RECORRENCIA_ID));
  }

  async valoresAnteriores(c: Competencia): Promise<Map<number, Centavos>> {
    const r = await this.cx.execute<{ RECORRENCIA_ID: number; VALOR: number }>(
      `SELECT x.recorrencia_id, x.valor FROM (
         SELECT l.recorrencia_id, l.valor,
                ROW_NUMBER() OVER (PARTITION BY l.recorrencia_id
                                   ORDER BY l.competencia DESC, l.id DESC) AS rn
         FROM lancamento l
         JOIN recorrencia r ON r.id = l.recorrencia_id AND r.usuario_id = l.usuario_id
         WHERE l.usuario_id = :usuarioId AND r.valor_variavel = 1
           AND l.competencia < TO_DATE(:comp, 'YYYY-MM-DD')
       ) x WHERE x.rn = 1`,
      { usuarioId: this.usuarioId, comp: c.primeiroDia() },
    );
    return new Map((r.rows ?? []).map((l) => [l.RECORRENCIA_ID, deDecimalOracle(l.VALOR)]));
  }
}
