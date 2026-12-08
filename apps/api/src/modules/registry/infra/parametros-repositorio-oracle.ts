import type { Conexao } from '../../../infra/oracle/conexao';
import type { Preferencias } from '../domain/parametros';
import type { RepositorioParametros } from '../domain/repositorios';

type Linha = {
  TOLERANCIA_DIAS: number;
  FUSO: string;
  MODO_ORCAMENTO: number;
  INCLUIR_TERCEIROS_NO_SALDO: number;
  USAR_LLM: number;
  PCT_NECESSIDADES: number;
  PCT_DESEJOS: number;
  PCT_POUPANCA: number;
};

export class ParametrosRepositorioOracle implements RepositorioParametros {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async obter(): Promise<Preferencias> {
    const r = await this.cx.execute<Linha>(
      `SELECT tolerancia_dias, fuso, modo_orcamento, incluir_terceiros_no_saldo, usar_llm,
              pct_necessidades, pct_desejos, pct_poupanca
       FROM parametro_usuario WHERE usuario_id = :usuarioId`,
      { usuarioId: this.usuarioId },
    );
    const l = r.rows?.[0];
    if (!l) throw new Error(`parametro_usuario ausente para o usuário ${this.usuarioId}`);
    return {
      toleranciaDias: l.TOLERANCIA_DIAS,
      fuso: l.FUSO,
      modoOrcamento: l.MODO_ORCAMENTO === 1,
      incluirTerceirosNoSaldo: l.INCLUIR_TERCEIROS_NO_SALDO === 1,
      usarLlm: l.USAR_LLM === 1,
      pctNecessidades: l.PCT_NECESSIDADES,
      pctDesejos: l.PCT_DESEJOS,
      pctPoupanca: l.PCT_POUPANCA,
    };
  }

  async salvar(p: Preferencias): Promise<void> {
    await this.cx.execute(
      `UPDATE parametro_usuario
       SET tolerancia_dias = :tolerancia, fuso = :fuso, modo_orcamento = :modo,
           incluir_terceiros_no_saldo = :terceiros, usar_llm = :llm,
           pct_necessidades = :pctN, pct_desejos = :pctD, pct_poupanca = :pctP, atualizado_em = SYSTIMESTAMP
       WHERE usuario_id = :usuarioId`,
      {
        tolerancia: p.toleranciaDias,
        fuso: p.fuso,
        modo: p.modoOrcamento ? 1 : 0,
        terceiros: p.incluirTerceirosNoSaldo ? 1 : 0,
        llm: p.usarLlm ? 1 : 0,
        pctN: p.pctNecessidades,
        pctD: p.pctDesejos,
        pctP: p.pctPoupanca,
        usuarioId: this.usuarioId,
      },
    );
  }
}
