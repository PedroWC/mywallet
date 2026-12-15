import type { Conexao } from '../../../infra/oracle/conexao';
import {
  type Centavos,
  Competencia,
  type DataCivil,
  dataNoFuso,
  deDecimalOracle,
  falha,
  normalizarEstabelecimento,
  ok,
  type Relogio,
  type Result,
} from '../../../shared-kernel';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import { cortarPorPontoDeCodigo, MAX_ESTABELECIMENTO_IMPORTADO } from '../application/importacao-lancamentos';
import type {
  CandidatoDaFatura,
  LancamentoGateway,
  LancamentoParaConferir,
  NovoLancamentoDoItem,
} from '../application/lancamento-gateway';
import { resolverReferencias } from '../application/referencias';
import { CompetenciaCalculator } from '../domain/competencia-calculator';
import { entradaInvalida, estabelecimentoVazio } from '../domain/erros';
import { validarDataNaoMuitoFutura, validarValor } from '../domain/lancamento-factory';
import type { RepositorioLancamentos } from '../domain/repositorios';

type Linha = {
  ID: number;
  DATA_LANCAMENTO: string;
  COMPETENCIA: string;
  ESTABELECIMENTO: string;
  VALOR: number;
  TIPO: 'DESPESA' | 'ESTORNO';
  PARCELAMENTO_ID: number | null;
  PARCELA_NUMERO: number | null;
  PARCELA_TOTAL: number | null;
  RESPONSAVEL_ID: number;
  RESPONSAVEL_NOME: string;
  CONFERIDO: number;
  MEIO_PAGAMENTO_ID: number;
};

const SELECT = `SELECT l.id, TO_CHAR(l.data_lancamento, 'YYYY-MM-DD') AS data_lancamento,
    TO_CHAR(l.competencia, 'YYYY-MM-DD') AS competencia, l.estabelecimento, l.valor, l.tipo,
    l.parcelamento_id, l.parcela_numero, pc.total_parcelas AS parcela_total, l.responsavel_id,
    r.nome AS responsavel_nome, l.conferido, l.meio_pagamento_id
  FROM lancamento l
  JOIN responsavel r ON r.id = l.responsavel_id AND r.usuario_id = l.usuario_id
  LEFT JOIN parcelamento pc ON pc.id = l.parcelamento_id AND pc.usuario_id = l.usuario_id`;

const paraCandidato = (l: Linha): CandidatoDaFatura => ({
  id: l.ID,
  data: l.DATA_LANCAMENTO,
  estabelecimento: l.ESTABELECIMENTO,
  valor: deDecimalOracle(l.VALOR),
  tipo: l.TIPO,
  parcelamentoId: l.PARCELAMENTO_ID,
  parcelaNumero: l.PARCELA_NUMERO,
  parcelaTotal: l.PARCELA_TOTAL,
  responsavelId: l.RESPONSAVEL_ID,
  responsavelNome: l.RESPONSAVEL_NOME,
  conferido: l.CONFERIDO === 1,
});

const MAX_OBSERVACAO = 500;

/** Trava só as linhas de `lancamento` (não responsável nem parcelamento). */
const TRAVAR = ' FOR UPDATE OF l.id';

const primeiroDia = (competencia: string): string => `${competencia}-01`;

export class LancamentoGatewayOracle implements LancamentoGateway {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
    private readonly cadastros: ConsultaCadastros,
    private readonly lancamentos: RepositorioLancamentos,
    private readonly relogio: Relogio,
  ) {}

  async candidatos(
    meioId: number,
    competencia: string,
    opcoes: { travar?: boolean } = {},
  ): Promise<CandidatoDaFatura[]> {
    const r = await this.cx.execute<Linha>(
      `${SELECT}
       WHERE l.usuario_id = :usuarioId AND l.meio_pagamento_id = :meioId
         AND l.competencia = TO_DATE(:comp, 'YYYY-MM-DD') AND l.tipo IN ('DESPESA', 'ESTORNO')
       ORDER BY l.data_lancamento, l.id${opcoes.travar ? TRAVAR : ''}`,
      { usuarioId: this.usuarioId, meioId, comp: primeiroDia(competencia) },
    );
    return (r.rows ?? []).map(paraCandidato);
  }

  async buscar(id: number, opcoes: { travar?: boolean } = {}): Promise<LancamentoParaConferir | null> {
    const r = await this.cx.execute<Linha>(
      `${SELECT} WHERE l.id = :id AND l.usuario_id = :usuarioId AND l.tipo IN ('DESPESA', 'ESTORNO')${
        opcoes.travar ? TRAVAR : ''
      }`,
      { id, usuarioId: this.usuarioId },
    );
    const l = r.rows?.[0];
    return l
      ? { ...paraCandidato(l), meioPagamentoId: l.MEIO_PAGAMENTO_ID, competencia: l.COMPETENCIA.slice(0, 7) }
      : null;
  }

  async marcarConferido(ids: number[], conferido: boolean): Promise<void> {
    for (let i = 0; i < ids.length; i += 1000) {
      const binds: Record<string, number> = { usuarioId: this.usuarioId, conf: conferido ? 1 : 0 };
      const nomes = ids.slice(i, i + 1000).map((id, j) => {
        binds[`id${j}`] = id;
        return `:id${j}`;
      });
      await this.cx.execute(
        `UPDATE lancamento SET conferido = :conf,
           conferido_em = CASE WHEN :conf = 1 THEN SYSTIMESTAMP END, atualizado_em = SYSTIMESTAMP
         WHERE usuario_id = :usuarioId AND tipo IN ('DESPESA', 'ESTORNO') AND id IN (${nomes.join(', ')})`,
        binds,
      );
    }
  }

  async ajustarAoItem(id: number, a: { valor?: Centavos; data?: DataCivil }): Promise<Result<void>> {
    if (a.valor !== undefined) {
      const v = validarValor(a.valor);
      if (!v.ok) return v;
    }
    if (a.data !== undefined) {
      const d = validarDataNaoMuitoFutura(a.data, await this.hoje());
      if (!d.ok) return d;
    }
    const atual = await this.buscar(id);
    if (!atual) return ok(undefined);
    const meio = await this.cadastros.meio(atual.meioPagamentoId);
    if (!meio) throw new Error('Meio de pagamento do lançamento não encontrado no ajuste da conferência');
    const data = a.data ?? atual.data;
    const alvo = Competencia.parse(atual.competencia);
    if (!alvo.ok) throw new RangeError('Competência do lançamento inválida');
    const { competenciaManual } = CompetenciaCalculator.forcada(
      data,
      { tipo: meio.tipo, diaFechamento: meio.diaFechamento },
      alvo.valor,
    );
    await this.cx.execute(
      `UPDATE lancamento SET valor = (:valor / 100), data_lancamento = TO_DATE(:data, 'YYYY-MM-DD'),
         competencia_manual = :compManual, a_confirmar = 0, conferido = 1,
         conferido_em = SYSTIMESTAMP, atualizado_em = SYSTIMESTAMP
       WHERE id = :id AND usuario_id = :usuarioId`,
      {
        valor: a.valor ?? atual.valor,
        data,
        compManual: competenciaManual ? 1 : 0,
        id,
        usuarioId: this.usuarioId,
      },
    );
    return ok(undefined);
  }

  private async hoje(): Promise<DataCivil> {
    return dataNoFuso(this.relogio.agora(), await this.cadastros.fuso());
  }

  async criarDoItem(e: NovoLancamentoDoItem): Promise<Result<number>> {
    const valor = validarValor(e.valor);
    if (!valor.ok) return valor;
    const data = validarDataNaoMuitoFutura(e.data, await this.hoje());
    if (!data.ok) return data;
    const alvo = Competencia.parse(e.competencia);
    if (!alvo.ok) return falha(entradaInvalida('competencia', 'Informe uma competência válida.'));
    const refs = await resolverReferencias(this.cadastros, e, {
      exigirAtivos: { meio: true, responsavel: true, categoria: true },
    });
    if (!refs.ok) return refs;
    const estabelecimento = cortarPorPontoDeCodigo(e.estabelecimento, MAX_ESTABELECIMENTO_IMPORTADO);
    const normalizado = normalizarEstabelecimento(estabelecimento);
    if (normalizado === '') return falha(estabelecimentoVazio());
    const { competencia, competenciaManual } = CompetenciaCalculator.forcada(
      e.data,
      refs.valor.meio,
      alvo.valor,
    );
    const id = await this.lancamentos.inserir({
      tipo: e.tipo,
      data: e.data,
      competencia,
      competenciaManual,
      estabelecimento,
      estabelecimentoNormalizado: normalizado,
      observacao: e.observacao === null ? null : cortarPorPontoDeCodigo(e.observacao, MAX_OBSERVACAO),
      valor: e.valor,
      meioPagamentoId: e.meioPagamentoId,
      responsavelId: e.responsavelId,
      categoriaId: e.categoriaId,
      pagoComReserva: false,
      aConfirmar: false,
      conferido: true,
      conferidoEm: new Date(),
      parcelamentoId: null,
      recorrenciaId: null,
      parcelaNumero: null,
      importacaoId: null,
      chaveImportacao: null,
    });
    return ok(id);
  }
}
