import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import type { ConvencaoCompetencia } from '../../../shared-kernel';
import type { Preferencias } from '../domain/parametros';
import type { RepositorioParametros } from '../domain/repositorios';

type Linha = {
  tolerancia_dias: number;
  fuso: string;
  modo_orcamento: boolean;
  incluir_terceiros_no_saldo: boolean;
  usar_llm: boolean;
  convencao_competencia: ConvencaoCompetencia;
  teto_por_categoria: boolean;
  pct_necessidades: string;
  pct_desejos: string;
  pct_poupanca: string;
  lembrar_faturas: boolean;
  lembrar_fixos: boolean;
};

export class ParametrosRepositorioPostgres implements RepositorioParametros {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async obter(): Promise<Preferencias> {
    const [l] = await consultar<Linha>(
      this.cx,
      `SELECT tolerancia_dias, fuso, modo_orcamento, incluir_terceiros_no_saldo, usar_llm,
              convencao_competencia, teto_por_categoria, pct_necessidades, pct_desejos, pct_poupanca,
              lembrar_faturas, lembrar_fixos
       FROM parametro_usuario WHERE usuario_id = $1`,
      [this.usuarioId],
    );
    if (!l) throw new Error(`parametro_usuario ausente para o usuário ${this.usuarioId}`);
    return {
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
    };
  }

  async salvar(p: Preferencias): Promise<void> {
    await executar(
      this.cx,
      `UPDATE parametro_usuario
       SET tolerancia_dias = $1, fuso = $2, modo_orcamento = $3, incluir_terceiros_no_saldo = $4,
           usar_llm = $5, pct_necessidades = $6, pct_desejos = $7, pct_poupanca = $8,
           convencao_competencia = $9, lembrar_faturas = $10, lembrar_fixos = $11, teto_por_categoria = $12,
           atualizado_em = now()
       WHERE usuario_id = $13`,
      [
        p.toleranciaDias,
        p.fuso,
        p.modoOrcamento,
        p.incluirTerceirosNoSaldo,
        p.usarLlm,
        p.pctNecessidades,
        p.pctDesejos,
        p.pctPoupanca,
        p.convencaoCompetencia,
        p.lembrarFaturas,
        p.lembrarFixos,
        p.tetoPorCategoria,
        this.usuarioId,
      ],
    );
  }
}
