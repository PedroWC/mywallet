import type { DadosDoUsuarioDoModulo } from '../../../application/dados-do-usuario';
import type { Conexao } from '../../../infra/oracle/conexao';
import { linhas } from '../../../infra/oracle/linhas';

/** Exporta e remove as tabelas do `registry` (só do usuário; RN-ISO-01). */
export class DadosRegistryOracle implements DadosDoUsuarioDoModulo<Conexao> {
  async exportar(cx: Conexao, usuarioId: number) {
    const b = { usuarioId };
    const preferencias = await linhas<{
      TOLERANCIA_DIAS: number;
      FUSO: string;
      MODO_ORCAMENTO: number;
      INCLUIR_TERCEIROS_NO_SALDO: number;
      USAR_LLM: number;
      PCT_NECESSIDADES: number;
      PCT_DESEJOS: number;
      PCT_POUPANCA: number;
    }>(
      cx,
      `SELECT tolerancia_dias, fuso, modo_orcamento, incluir_terceiros_no_saldo, usar_llm,
              pct_necessidades, pct_desejos, pct_poupanca
       FROM parametro_usuario WHERE usuario_id = :usuarioId`,
      b,
    );
    const meios = await linhas<{
      ID: number;
      NOME: string;
      TIPO: string;
      DIA_FECHAMENTO: number | null;
      DIA_VENCIMENTO: number | null;
      EMISSOR: string | null;
      ATIVO: number;
      CRIADO_EM: Date;
    }>(
      cx,
      `SELECT id, nome, tipo, dia_fechamento, dia_vencimento, emissor, ativo, criado_em
       FROM meio_pagamento WHERE usuario_id = :usuarioId ORDER BY id`,
      b,
    );
    const responsaveis = await linhas<{
      ID: number;
      NOME: string;
      TITULAR: number;
      ATIVO: number;
      CRIADO_EM: Date;
    }>(
      cx,
      `SELECT id, nome, titular, ativo, criado_em FROM responsavel
       WHERE usuario_id = :usuarioId ORDER BY id`,
      b,
    );
    const categorias = await linhas<{
      ID: number;
      NOME: string;
      GRUPO_ORCAMENTO: string | null;
      ATIVA: number;
      CRIADO_EM: Date;
    }>(
      cx,
      `SELECT id, nome, grupo_orcamento, ativa, criado_em FROM categoria
       WHERE usuario_id = :usuarioId ORDER BY id`,
      b,
    );
    return {
      preferencias: preferencias.map((l) => ({
        toleranciaDias: l.TOLERANCIA_DIAS,
        fuso: l.FUSO,
        modoOrcamento: l.MODO_ORCAMENTO === 1,
        incluirTerceirosNoSaldo: l.INCLUIR_TERCEIROS_NO_SALDO === 1,
        usarLlm: l.USAR_LLM === 1,
        pctNecessidades: Number(l.PCT_NECESSIDADES),
        pctDesejos: Number(l.PCT_DESEJOS),
        pctPoupanca: Number(l.PCT_POUPANCA),
      })),
      meiosPagamento: meios.map((l) => ({
        id: l.ID,
        nome: l.NOME,
        tipo: l.TIPO,
        diaFechamento: l.DIA_FECHAMENTO,
        diaVencimento: l.DIA_VENCIMENTO,
        emissor: l.EMISSOR,
        ativo: l.ATIVO === 1,
        criadoEm: l.CRIADO_EM.toISOString(),
      })),
      responsaveis: responsaveis.map((l) => ({
        id: l.ID,
        nome: l.NOME,
        titular: l.TITULAR === 1,
        ativo: l.ATIVO === 1,
        criadoEm: l.CRIADO_EM.toISOString(),
      })),
      categorias: categorias.map((l) => ({
        id: l.ID,
        nome: l.NOME,
        grupoOrcamento: l.GRUPO_ORCAMENTO,
        ativa: l.ATIVA === 1,
        criadoEm: l.CRIADO_EM.toISOString(),
      })),
    };
  }

  async remover(cx: Conexao, usuarioId: number): Promise<void> {
    for (const sql of [
      'DELETE FROM categoria WHERE usuario_id = :usuarioId',
      'DELETE FROM meio_pagamento WHERE usuario_id = :usuarioId',
      'DELETE FROM responsavel WHERE usuario_id = :usuarioId',
      'DELETE FROM parametro_usuario WHERE usuario_id = :usuarioId',
    ]) {
      await cx.execute(sql, { usuarioId });
    }
  }
}
