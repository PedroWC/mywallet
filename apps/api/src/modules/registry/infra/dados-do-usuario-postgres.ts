import type { DadosDoUsuarioDoModulo } from '../../../application/dados-do-usuario';
import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';

/** Exporta e remove as tabelas do `registry` (só do usuário; RN-ISO-01). */
export class DadosRegistryPostgres implements DadosDoUsuarioDoModulo<Conexao> {
  async exportar(cx: Conexao, usuarioId: number) {
    const b = [usuarioId];
    const preferencias = await consultar<{
      tolerancia_dias: number;
      fuso: string;
      modo_orcamento: boolean;
      incluir_terceiros_no_saldo: boolean;
      usar_llm: boolean;
      convencao_competencia: string;
      pct_necessidades: string;
      pct_desejos: string;
      pct_poupanca: string;
    }>(
      cx,
      `SELECT tolerancia_dias, fuso, modo_orcamento, incluir_terceiros_no_saldo, usar_llm,
              convencao_competencia, pct_necessidades, pct_desejos, pct_poupanca
       FROM parametro_usuario WHERE usuario_id = $1`,
      b,
    );
    const meios = await consultar<{
      id: number;
      nome: string;
      tipo: string;
      dia_fechamento: number | null;
      dia_vencimento: number | null;
      emissor: string | null;
      ativo: boolean;
      criado_em: Date;
    }>(
      cx,
      `SELECT id, nome, tipo, dia_fechamento, dia_vencimento, emissor, ativo, criado_em
       FROM meio_pagamento WHERE usuario_id = $1 ORDER BY id`,
      b,
    );
    const responsaveis = await consultar<{
      id: number;
      nome: string;
      titular: boolean;
      ativo: boolean;
      criado_em: Date;
    }>(
      cx,
      `SELECT id, nome, titular, ativo, criado_em FROM responsavel
       WHERE usuario_id = $1 ORDER BY id`,
      b,
    );
    const categorias = await consultar<{
      id: number;
      nome: string;
      grupo_orcamento: string | null;
      ativa: boolean;
      criado_em: Date;
    }>(
      cx,
      `SELECT id, nome, grupo_orcamento, ativa, criado_em FROM categoria
       WHERE usuario_id = $1 ORDER BY id`,
      b,
    );
    return {
      preferencias: preferencias.map((l) => ({
        toleranciaDias: l.tolerancia_dias,
        fuso: l.fuso,
        modoOrcamento: l.modo_orcamento,
        incluirTerceirosNoSaldo: l.incluir_terceiros_no_saldo,
        usarLlm: l.usar_llm,
        convencaoCompetencia: l.convencao_competencia,
        pctNecessidades: Number(l.pct_necessidades),
        pctDesejos: Number(l.pct_desejos),
        pctPoupanca: Number(l.pct_poupanca),
      })),
      meiosPagamento: meios.map((l) => ({
        id: l.id,
        nome: l.nome,
        tipo: l.tipo,
        diaFechamento: l.dia_fechamento,
        diaVencimento: l.dia_vencimento,
        emissor: l.emissor,
        ativo: l.ativo,
        criadoEm: l.criado_em.toISOString(),
      })),
      responsaveis: responsaveis.map((l) => ({
        id: l.id,
        nome: l.nome,
        titular: l.titular,
        ativo: l.ativo,
        criadoEm: l.criado_em.toISOString(),
      })),
      categorias: categorias.map((l) => ({
        id: l.id,
        nome: l.nome,
        grupoOrcamento: l.grupo_orcamento,
        ativa: l.ativa,
        criadoEm: l.criado_em.toISOString(),
      })),
    };
  }

  async remover(cx: Conexao, usuarioId: number): Promise<void> {
    for (const sql of [
      'DELETE FROM categoria WHERE usuario_id = $1',
      'DELETE FROM meio_pagamento WHERE usuario_id = $1',
      'DELETE FROM responsavel WHERE usuario_id = $1',
      'DELETE FROM parametro_usuario WHERE usuario_id = $1',
    ]) {
      await executar(cx, sql, [usuarioId]);
    }
  }
}
