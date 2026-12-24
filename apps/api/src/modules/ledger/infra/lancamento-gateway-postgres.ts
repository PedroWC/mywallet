import { redistribuirProporcional } from '@extrato/shared';
import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import {
  type Centavos,
  Competencia,
  type DataCivil,
  dataNoFuso,
  deDecimal,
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
import { DivisaoRepositorioPostgres } from './divisao-repositorio-postgres';

type Linha = {
  id: number;
  data_lancamento: string;
  competencia: string;
  estabelecimento: string;
  valor: string;
  tipo: 'DESPESA' | 'ESTORNO';
  parcelamento_id: number | null;
  parcela_numero: number | null;
  parcela_total: number | null;
  responsavel_id: number;
  responsavel_nome: string;
  conferido: boolean;
  meio_pagamento_id: number;
};

const SELECT = `SELECT l.id, to_char(l.data_lancamento, 'YYYY-MM-DD') AS data_lancamento,
    to_char(l.competencia, 'YYYY-MM-DD') AS competencia, l.estabelecimento, l.valor, l.tipo,
    l.parcelamento_id, l.parcela_numero, pc.total_parcelas AS parcela_total, l.responsavel_id,
    r.nome AS responsavel_nome, l.conferido, l.meio_pagamento_id
  FROM lancamento l
  JOIN responsavel r ON r.id = l.responsavel_id AND r.usuario_id = l.usuario_id
  LEFT JOIN parcelamento pc ON pc.id = l.parcelamento_id AND pc.usuario_id = l.usuario_id`;

const paraCandidato = (l: Linha): CandidatoDaFatura => ({
  id: l.id,
  data: l.data_lancamento,
  estabelecimento: l.estabelecimento,
  valor: deDecimal(l.valor),
  tipo: l.tipo,
  parcelamentoId: l.parcelamento_id,
  parcelaNumero: l.parcela_numero,
  parcelaTotal: l.parcela_total,
  responsavelId: l.responsavel_id,
  responsavelNome: l.responsavel_nome,
  conferido: l.conferido,
});

const MAX_OBSERVACAO = 500;

const primeiroDia = (competencia: string): string => `${competencia}-01`;

export class LancamentoGatewayPostgres implements LancamentoGateway {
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
    const filtro = `l.usuario_id = $1 AND l.meio_pagamento_id = $2
         AND l.competencia = to_date($3, 'YYYY-MM-DD') AND l.tipo IN ('DESPESA', 'ESTORNO')`;
    const params = [this.usuarioId, meioId, primeiroDia(competencia)];
    if (opcoes.travar) await this.travar(filtro, params);
    const r = await consultar<Linha>(
      this.cx,
      `${SELECT}
       WHERE ${filtro}
       ORDER BY l.data_lancamento, l.id`,
      params,
    );
    return r.map(paraCandidato);
  }

  async totaisDasFaturas(
    faturas: { id: number; meioId: number; competencia: string }[],
    vinculos: { lancamentoId: number; faturaId: number }[],
  ): Promise<Map<number, Centavos>> {
    const r = await consultar<{ fatura_id: number; total: string }>(
      this.cx,
      `SELECT f.id AS fatura_id, SUM(CASE WHEN l.tipo = 'ESTORNO' THEN -l.valor ELSE l.valor END) AS total
       FROM unnest($2::int[], $3::int[], $4::date[]) AS f(id, meio_id, competencia)
       JOIN lancamento l ON l.usuario_id = $1 AND l.meio_pagamento_id = f.meio_id
         AND l.competencia = f.competencia AND l.tipo IN ('DESPESA', 'ESTORNO')
       LEFT JOIN unnest($5::int[], $6::int[]) AS v(lancamento_id, fatura_id) ON v.lancamento_id = l.id
       WHERE v.fatura_id IS NULL OR v.fatura_id = f.id
       GROUP BY f.id`,
      [
        this.usuarioId,
        faturas.map((f) => f.id),
        faturas.map((f) => f.meioId),
        faturas.map((f) => primeiroDia(f.competencia)),
        vinculos.map((v) => v.lancamentoId),
        vinculos.map((v) => v.faturaId),
      ],
    );
    return new Map(r.map((l) => [l.fatura_id, deDecimal(l.total)]));
  }

  async buscar(id: number, opcoes: { travar?: boolean } = {}): Promise<LancamentoParaConferir | null> {
    const filtro = `l.id = $1 AND l.usuario_id = $2 AND l.tipo IN ('DESPESA', 'ESTORNO')`;
    const params = [id, this.usuarioId];
    if (opcoes.travar) await this.travar(filtro, params);
    const [l] = await consultar<Linha>(this.cx, `${SELECT} WHERE ${filtro}`, params);
    return l
      ? { ...paraCandidato(l), meioPagamentoId: l.meio_pagamento_id, competencia: l.competencia.slice(0, 7) }
      : null;
  }

  /**
   * Trava antes de ler, sem junções. Com `FOR UPDATE` e `JOIN` na mesma instrução, o PostgreSQL
   * reavalia a linha que mudou durante a espera contra o `responsavel` já lido e a descarta.
   */
  private async travar(filtro: string, params: (number | string)[]): Promise<void> {
    await consultar(
      this.cx,
      `SELECT l.id FROM lancamento l WHERE ${filtro} ORDER BY l.data_lancamento, l.id FOR UPDATE`,
      params,
    );
  }

  async marcarConferido(ids: number[], conferido: boolean): Promise<void> {
    await executar(
      this.cx,
      `UPDATE lancamento SET conferido = $1,
         conferido_em = CASE WHEN $1 THEN now() END, atualizado_em = now()
       WHERE usuario_id = $2 AND tipo IN ('DESPESA', 'ESTORNO') AND id = ANY($3::int[])`,
      [conferido, this.usuarioId, ids],
    );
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
    const meio = await this.cadastros.meioParaCompetencia(atual.meioPagamentoId);
    if (!meio) throw new Error('Meio de pagamento do lançamento não encontrado no ajuste da conferência');
    const data = a.data ?? atual.data;
    const alvo = Competencia.parse(atual.competencia);
    if (!alvo.ok) throw new RangeError('Competência do lançamento inválida');
    const { competenciaManual } = CompetenciaCalculator.forcada(data, meio, alvo.valor);
    await executar(
      this.cx,
      `UPDATE lancamento SET valor = ($1::numeric / 100), data_lancamento = to_date($2, 'YYYY-MM-DD'),
         competencia_manual = $3, a_confirmar = false, conferido = true,
         conferido_em = now(), atualizado_em = now()
       WHERE id = $4 AND usuario_id = $5`,
      [a.valor ?? atual.valor, data, competenciaManual, id, this.usuarioId],
    );
    // #10, RN-DIV-04: o valor da fatura vale; a divisão acompanha em proporção, com a soma exata.
    if (a.valor !== undefined && a.valor !== atual.valor) {
      const divisoes = new DivisaoRepositorioPostgres(this.cx, this.usuarioId);
      const partes = (await divisoes.dosLancamentos([id])).get(id);
      // Valor menor que uma parte por responsável não se divide: a divisão se desfaz (RN-DIV-01).
      if (partes)
        await divisoes.substituir(
          id,
          a.valor < partes.length ? [] : redistribuirProporcional(partes, a.valor),
        );
    }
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
