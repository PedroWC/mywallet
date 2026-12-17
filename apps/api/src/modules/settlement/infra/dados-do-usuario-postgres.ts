import type { DadosDoUsuarioDoModulo } from '../../../application/dados-do-usuario';
import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import { deDecimal } from '../../../shared-kernel';

/** Exporta e remove os acertos do usuário (RN-ISO-01). */
export class DadosSettlementPostgres implements DadosDoUsuarioDoModulo<Conexao> {
  async exportar(cx: Conexao, usuarioId: number) {
    const acertos = await consultar<{
      id: number;
      responsavel_id: number;
      data_acerto: string;
      valor: string;
      sentido: string;
      observacao: string | null;
      criado_em: Date;
    }>(
      cx,
      `SELECT id, responsavel_id, to_char(data_acerto, 'YYYY-MM-DD') AS data_acerto, valor, sentido,
              observacao, criado_em
       FROM acerto WHERE usuario_id = $1 ORDER BY id`,
      [usuarioId],
    );
    return {
      acertos: acertos.map((l) => ({
        id: l.id,
        responsavelId: l.responsavel_id,
        data: l.data_acerto,
        valor: deDecimal(l.valor),
        sentido: l.sentido,
        observacao: l.observacao,
        criadoEm: l.criado_em.toISOString(),
      })),
    };
  }

  async remover(cx: Conexao, usuarioId: number): Promise<void> {
    await executar(cx, 'DELETE FROM acerto WHERE usuario_id = $1', [usuarioId]);
  }
}
