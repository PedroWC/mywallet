import oracledb from 'oracledb';
import type { Conexao } from '../../../infra/oracle/conexao';
import { ehViolacaoDoIndice } from '../../../infra/oracle/erros-oracle';
import { Competencia, normalizarEstabelecimento } from '../../../shared-kernel';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import type { GravadorDeImportados, LancamentoImportado } from '../application/importacao-lancamentos';
import { CompetenciaCalculator } from '../domain/competencia-calculator';
import type { MeioParaCompetencia } from '../domain/lancamento';

const LOTE_BINDS = 500;
const INDICE_CHAVE = 'UX_LANC_CHAVE_IMPORTACAO';

/**
 * Limites das colunas (em caracteres, migração 004). Texto da planilha acima disso é CORTADO no limite
 * (decisão da Task 9: a linha entra; a chave RN-IMP-06 usa o texto completo, então reimportar não duplica).
 */
const MAX_ESTAB = 200;
const MAX_OBS = 500;

/** Corta por ponto de código (o Oracle conta caracteres; `slice` partiria pares substitutos). */
const cortar = (s: string, max: number) => {
  const cps = Array.from(s);
  return cps.length <= max ? s : cps.slice(0, max).join('');
};

const INSERT = `INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, competencia_manual,
    estabelecimento, estabelecimento_normalizado, observacao, valor, meio_pagamento_id, responsavel_id,
    categoria_id, pago_com_reserva, conferido, conferido_em, importacao_id, chave_importacao)
  VALUES (:usuarioId, :tipo, TO_DATE(:data, 'YYYY-MM-DD'), TO_DATE(:comp, 'YYYY-MM-DD'), :compManual,
    :estab, :estabNorm, :obs, (:valor / 100), :meioId, :responsavelId, :categoriaId, :reserva,
    :conferido, CASE WHEN :conferido = 1 THEN SYSTIMESTAMP END, :importacaoId, :chave)`;

const texto = (maxSize: number) => ({ type: oracledb.STRING, maxSize });
const numero = { type: oracledb.NUMBER };
const BIND_DEFS = {
  usuarioId: numero,
  tipo: texto(15),
  data: texto(10),
  comp: texto(10),
  compManual: numero,
  // maxSize em bytes: até 4 por caractere em UTF-8.
  estab: texto(MAX_ESTAB * 4),
  estabNorm: texto(MAX_ESTAB * 4),
  obs: texto(MAX_OBS * 4),
  valor: numero,
  meioId: numero,
  responsavelId: numero,
  categoriaId: numero,
  reserva: numero,
  conferido: numero,
  importacaoId: numero,
  chave: texto(64),
};

/**
 * Grava lançamentos importados com `executeMany` + `batchErrors` (RN-IMP-06): só a violação de
 * `ux_lanc_chave_importacao` conta como já importada; qualquer outro erro sobe e a UoW desfaz tudo.
 */
export class GravadorDeImportadosOracle implements GravadorDeImportados {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
    private readonly cadastros: ConsultaCadastros,
  ) {}

  async existentes(chaves: string[]): Promise<Set<string>> {
    const achadas = new Set<string>();
    const unicas = [...new Set(chaves)];
    for (let i = 0; i < unicas.length; i += LOTE_BINDS) {
      const lote = unicas.slice(i, i + LOTE_BINDS);
      const binds: Record<string, string | number> = { usuarioId: this.usuarioId };
      lote.forEach((c, j) => {
        binds[`c${j}`] = c;
      });
      const lista = lote.map((_, j) => `:c${j}`).join(', ');
      // Mesmas expressões do índice funcional ux_lanc_chave_importacao, para usá-lo.
      const r = await this.cx.execute<{ CHAVE: string }>(
        `SELECT chave_importacao AS chave FROM lancamento
          WHERE usuario_id = :usuarioId
            AND CASE WHEN chave_importacao IS NOT NULL THEN usuario_id END = :usuarioId
            AND CASE WHEN chave_importacao IS NOT NULL THEN chave_importacao END IN (${lista})`,
        binds,
        { outFormat: oracledb.OUT_FORMAT_OBJECT },
      );
      for (const l of r.rows ?? []) achadas.add(l.CHAVE);
    }
    return achadas;
  }

  async gravar(
    linhas: LancamentoImportado[],
    importacaoId: number,
  ): Promise<{ gravados: number; jaExistentes: number }> {
    if (linhas.length === 0) return { gravados: 0, jaExistentes: 0 };
    const meios = await this.meios(linhas);
    const binds = linhas.map((l) => {
      const alvo = Competencia.parse(l.competencia);
      if (!alvo.ok) throw new RangeError('Competência de importação inválida');
      const { competencia, competenciaManual } = CompetenciaCalculator.forcada(
        l.data,
        meios.get(l.meioPagamentoId) as MeioParaCompetencia,
        alvo.valor,
      );
      const estab = cortar(l.estabelecimento, MAX_ESTAB);
      return {
        usuarioId: this.usuarioId,
        tipo: l.tipo,
        data: l.data,
        comp: competencia.primeiroDia(),
        compManual: competenciaManual ? 1 : 0,
        estab,
        estabNorm: normalizarEstabelecimento(estab),
        obs: l.observacao === null ? null : cortar(l.observacao, MAX_OBS),
        valor: l.valor,
        meioId: l.meioPagamentoId,
        responsavelId: l.responsavelId,
        categoriaId: l.categoriaId,
        reserva: l.pagoComReserva ? 1 : 0,
        conferido: l.conferido ? 1 : 0,
        importacaoId,
        chave: l.chaveImportacao,
      };
    });
    const r = await this.cx.executeMany(INSERT, binds, { batchErrors: true, bindDefs: BIND_DEFS });
    let jaExistentes = 0;
    for (const erro of r.batchErrors ?? []) {
      if (!ehViolacaoDoIndice(erro, INDICE_CHAVE)) throw erro;
      jaExistentes++;
    }
    return { gravados: linhas.length - jaExistentes, jaExistentes };
  }

  /** Meios referenciados (já validados pelo caso de uso: do usuário e ativos). */
  private async meios(linhas: LancamentoImportado[]): Promise<Map<number, MeioParaCompetencia>> {
    const mapa = new Map<number, MeioParaCompetencia>();
    for (const id of new Set(linhas.map((l) => l.meioPagamentoId))) {
      const m = await this.cadastros.meio(id);
      if (!m) throw new Error('Meio de pagamento não encontrado na gravação da importação');
      mapa.set(id, { tipo: m.tipo, diaFechamento: m.diaFechamento });
    }
    return mapa;
  }
}
