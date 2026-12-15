import type { DadosDoUsuarioDoModulo } from '../../../application/dados-do-usuario';
import type { Conexao } from '../../../infra/oracle/conexao';
import { linhas } from '../../../infra/oracle/linhas';
import { deDecimalOracle } from '../../../shared-kernel';

/** Exporta e remove os acertos do usuário (RN-ISO-01). */
export class DadosSettlementOracle implements DadosDoUsuarioDoModulo<Conexao> {
  async exportar(cx: Conexao, usuarioId: number) {
    const acertos = await linhas<{
      ID: number;
      RESPONSAVEL_ID: number;
      DATA_ACERTO: string;
      VALOR: number;
      SENTIDO: string;
      OBSERVACAO: string | null;
      CRIADO_EM: Date;
    }>(
      cx,
      `SELECT id, responsavel_id, TO_CHAR(data_acerto, 'YYYY-MM-DD') AS data_acerto, valor, sentido,
              observacao, criado_em
       FROM acerto WHERE usuario_id = :usuarioId ORDER BY id`,
      { usuarioId },
    );
    return {
      acertos: acertos.map((l) => ({
        id: l.ID,
        responsavelId: l.RESPONSAVEL_ID,
        data: l.DATA_ACERTO,
        valor: deDecimalOracle(l.VALOR),
        sentido: l.SENTIDO,
        observacao: l.OBSERVACAO,
        criadoEm: l.CRIADO_EM.toISOString(),
      })),
    };
  }

  async remover(cx: Conexao, usuarioId: number): Promise<void> {
    await cx.execute('DELETE FROM acerto WHERE usuario_id = :usuarioId', { usuarioId });
  }
}
