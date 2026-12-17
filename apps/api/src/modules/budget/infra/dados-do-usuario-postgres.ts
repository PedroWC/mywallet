import type { DadosDoUsuarioDoModulo } from '../../../application/dados-do-usuario';
import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import { deDecimal } from '../../../shared-kernel';

/** Exporta e remove as metas da reserva do usuário (RN-ISO-01). */
export class DadosBudgetPostgres implements DadosDoUsuarioDoModulo<Conexao> {
  async exportar(cx: Conexao, usuarioId: number) {
    const metas = await consultar<{
      id: number;
      competencia: string;
      valor_meta: string | null;
      pct_receita: string | null;
    }>(
      cx,
      `SELECT id, to_char(competencia, 'YYYY-MM') AS competencia, valor_meta, pct_receita
       FROM meta_mensal WHERE usuario_id = $1 ORDER BY id`,
      [usuarioId],
    );
    return {
      metasReserva: metas.map((l) => {
        const base = { id: l.id, competencia: l.competencia };
        if (l.valor_meta !== null) return { ...base, tipo: 'VALOR', valor: deDecimal(l.valor_meta) };
        if (l.pct_receita !== null) return { ...base, tipo: 'PERCENTUAL', percentual: Number(l.pct_receita) };
        return { ...base, tipo: 'NENHUMA' };
      }),
    };
  }

  async remover(cx: Conexao, usuarioId: number): Promise<void> {
    await executar(cx, 'DELETE FROM meta_mensal WHERE usuario_id = $1', [usuarioId]);
  }
}
