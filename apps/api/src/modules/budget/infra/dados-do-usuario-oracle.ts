import type { DadosDoUsuarioDoModulo } from '../../../application/dados-do-usuario';
import type { Conexao } from '../../../infra/oracle/conexao';
import { linhas } from '../../../infra/oracle/linhas';
import { deDecimalOracle } from '../../../shared-kernel';

/** Exporta e remove as metas da reserva do usuário (RN-ISO-01). */
export class DadosBudgetOracle implements DadosDoUsuarioDoModulo<Conexao> {
  async exportar(cx: Conexao, usuarioId: number) {
    const metas = await linhas<{
      ID: number;
      COMPETENCIA: string;
      VALOR_META: number | null;
      PCT_RECEITA: number | null;
    }>(
      cx,
      `SELECT id, TO_CHAR(competencia, 'YYYY-MM') AS competencia, valor_meta, pct_receita
       FROM meta_mensal WHERE usuario_id = :usuarioId ORDER BY id`,
      { usuarioId },
    );
    return {
      metasReserva: metas.map((l) => {
        const base = { id: l.ID, competencia: l.COMPETENCIA };
        if (l.VALOR_META !== null) return { ...base, tipo: 'VALOR', valor: deDecimalOracle(l.VALOR_META) };
        if (l.PCT_RECEITA !== null) return { ...base, tipo: 'PERCENTUAL', percentual: Number(l.PCT_RECEITA) };
        return { ...base, tipo: 'NENHUMA' };
      }),
    };
  }

  async remover(cx: Conexao, usuarioId: number): Promise<void> {
    await cx.execute('DELETE FROM meta_mensal WHERE usuario_id = :usuarioId', { usuarioId });
  }
}
