import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar } from '../../../infra/postgres/linhas';
import { Competencia, normalizarEstabelecimento } from '../../../shared-kernel';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import {
  cortarPorPontoDeCodigo,
  type GravadorDeImportados,
  type LancamentoImportado,
  MAX_ESTABELECIMENTO_IMPORTADO,
} from '../application/importacao-lancamentos';
import { CompetenciaCalculator } from '../domain/competencia-calculator';
import type { MeioParaCompetencia } from '../domain/lancamento';

/**
 * Limites das colunas (em caracteres, migração 004). Texto da planilha acima disso é CORTADO no limite
 * (decisão da Task 9: a linha entra; a chave RN-IMP-06 usa o texto completo, então reimportar não duplica).
 */
const MAX_ESTAB = MAX_ESTABELECIMENTO_IMPORTADO;
const MAX_OBS = 500;
const cortar = cortarPorPontoDeCodigo;

/**
 * Uma instrução para o lote inteiro (um array por coluna). `ON CONFLICT` só na chave de importação:
 * qualquer outra violação sobe e a UoW desfaz tudo (RN-IMP-06).
 */
const INSERT = `INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, competencia_manual,
    estabelecimento, estabelecimento_normalizado, observacao, valor, meio_pagamento_id, responsavel_id,
    categoria_id, pago_com_reserva, conferido, conferido_em, importacao_id, chave_importacao)
  SELECT $1::integer, t.tipo, to_date(t.data, 'YYYY-MM-DD'), to_date(t.comp, 'YYYY-MM-DD'), t.comp_manual,
    t.estab, t.estab_norm, t.obs, (t.valor / 100), t.meio_id, t.responsavel_id, t.categoria_id,
    t.reserva, t.conferido, CASE WHEN t.conferido THEN now() END, $2::integer, t.chave
  FROM unnest($3::text[], $4::text[], $5::text[], $6::boolean[], $7::text[], $8::text[], $9::text[],
    $10::numeric[], $11::int[], $12::int[], $13::int[], $14::boolean[], $15::boolean[], $16::text[])
    AS t(tipo, data, comp, comp_manual, estab, estab_norm, obs, valor, meio_id, responsavel_id,
      categoria_id, reserva, conferido, chave)
  ON CONFLICT (usuario_id, chave_importacao) WHERE chave_importacao IS NOT NULL DO NOTHING
  RETURNING id`;

/** Grava lançamentos importados; chave já existente conta como já importada (RN-IMP-06). */
export class GravadorDeImportadosPostgres implements GravadorDeImportados {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
    private readonly cadastros: ConsultaCadastros,
  ) {}

  async existentes(chaves: string[]): Promise<Set<string>> {
    const r = await consultar<{ chave: string }>(
      this.cx,
      `SELECT chave_importacao AS chave FROM lancamento
        WHERE usuario_id = $1 AND chave_importacao IS NOT NULL AND chave_importacao = ANY($2::text[])`,
      [this.usuarioId, [...new Set(chaves)]],
    );
    return new Set(r.map((l) => l.chave));
  }

  async gravar(
    linhas: LancamentoImportado[],
    importacaoId: number,
  ): Promise<{ gravados: number; jaExistentes: number }> {
    if (linhas.length === 0) return { gravados: 0, jaExistentes: 0 };
    const meios = await this.meios(linhas);
    const prontas = linhas.map((l) => {
      const alvo = Competencia.parse(l.competencia);
      if (!alvo.ok) throw new RangeError('Competência de importação inválida');
      const { competencia, competenciaManual } = CompetenciaCalculator.forcada(
        l.data,
        meios.get(l.meioPagamentoId) as MeioParaCompetencia,
        alvo.valor,
      );
      const estab = cortar(l.estabelecimento, MAX_ESTAB);
      return {
        ...l,
        competencia: competencia.primeiroDia(),
        competenciaManual,
        estab,
        estabNorm: normalizarEstabelecimento(estab),
        obs: l.observacao === null ? null : cortar(l.observacao, MAX_OBS),
      };
    });
    const coluna = <T>(f: (l: (typeof prontas)[number]) => T): T[] => prontas.map(f);
    const gravados = await consultar<{ id: number }>(this.cx, INSERT, [
      this.usuarioId,
      importacaoId,
      coluna((l) => l.tipo),
      coluna((l) => l.data),
      coluna((l) => l.competencia),
      coluna((l) => l.competenciaManual),
      coluna((l) => l.estab),
      coluna((l) => l.estabNorm),
      coluna((l) => l.obs),
      // Centavos inteiros em numeric; a divisão por 100 é exata no banco.
      coluna((l) => l.valor),
      coluna((l) => l.meioPagamentoId),
      coluna((l) => l.responsavelId),
      coluna((l) => l.categoriaId),
      coluna((l) => l.pagoComReserva),
      coluna((l) => l.conferido),
      coluna((l) => l.chaveImportacao),
    ]);
    return { gravados: gravados.length, jaExistentes: linhas.length - gravados.length };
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
