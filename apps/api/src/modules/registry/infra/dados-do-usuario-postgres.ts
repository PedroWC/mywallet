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
      teto_por_categoria: boolean;
      pct_necessidades: string;
      pct_desejos: string;
      pct_poupanca: string;
      lembrar_faturas: boolean;
      lembrar_fixos: boolean;
    }>(
      cx,
      `SELECT tolerancia_dias, fuso, modo_orcamento, incluir_terceiros_no_saldo, usar_llm,
              convencao_competencia, teto_por_categoria, pct_necessidades, pct_desejos, pct_poupanca,
              lembrar_faturas, lembrar_fixos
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
      combustivel: boolean;
      ativa: boolean;
      criado_em: Date;
    }>(
      cx,
      `SELECT id, nome, grupo_orcamento, combustivel, ativa, criado_em FROM categoria
       WHERE usuario_id = $1 ORDER BY id`,
      b,
    );
    const veiculos = await consultar<{
      id: number;
      nome: string;
      combustivel_padrao: string;
      ativo: boolean;
      criado_em: Date;
    }>(
      cx,
      `SELECT id, nome, combustivel_padrao, ativo, criado_em FROM veiculo
       WHERE usuario_id = $1 ORDER BY id`,
      b,
    );
    // Km em inteiro; preço em milésimos de real e litros em mililitros (sem ponto flutuante, ADR-03).
    const abastecimentos = await consultar<{
      lancamento_id: number;
      veiculo_id: number;
      odometro_km: number;
      preco_litro_milesimos: number;
      litros_ml: number;
      combustivel: string;
      tanque_cheio: boolean;
    }>(
      cx,
      `SELECT lancamento_id, veiculo_id, odometro_km,
              (preco_litro * 1000)::int AS preco_litro_milesimos, (litros * 1000)::int AS litros_ml,
              combustivel, tanque_cheio
       FROM abastecimento WHERE usuario_id = $1 ORDER BY lancamento_id`,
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
        tetoPorCategoria: l.teto_por_categoria,
        pctNecessidades: Number(l.pct_necessidades),
        pctDesejos: Number(l.pct_desejos),
        pctPoupanca: Number(l.pct_poupanca),
        lembrarFaturas: l.lembrar_faturas,
        lembrarFixos: l.lembrar_fixos,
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
        combustivel: l.combustivel,
        ativa: l.ativa,
        criadoEm: l.criado_em.toISOString(),
      })),
      abastecimentos: abastecimentos.map((l) => ({
        lancamentoId: l.lancamento_id,
        veiculoId: l.veiculo_id,
        odometroKm: l.odometro_km,
        precoLitroMilesimos: l.preco_litro_milesimos,
        litrosMl: l.litros_ml,
        combustivel: l.combustivel,
        tanqueCheio: l.tanque_cheio,
      })),
      veiculos: veiculos.map((l) => ({
        id: l.id,
        nome: l.nome,
        combustivelPadrao: l.combustivel_padrao,
        ativo: l.ativo,
        criadoEm: l.criado_em.toISOString(),
      })),
    };
  }

  async remover(cx: Conexao, usuarioId: number): Promise<void> {
    for (const sql of [
      // Abastecimento é filho de lançamento e de veículo; já saiu com o ledger, mas o veículo não pode ficar preso.
      'DELETE FROM abastecimento WHERE usuario_id = $1',
      'DELETE FROM veiculo WHERE usuario_id = $1',
      'DELETE FROM categoria WHERE usuario_id = $1',
      'DELETE FROM meio_pagamento WHERE usuario_id = $1',
      'DELETE FROM responsavel WHERE usuario_id = $1',
      'DELETE FROM parametro_usuario WHERE usuario_id = $1',
    ]) {
      await executar(cx, sql, [usuarioId]);
    }
  }
}
