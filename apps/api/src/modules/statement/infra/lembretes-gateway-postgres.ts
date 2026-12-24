import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar } from '../../../infra/postgres/linhas';
import type { LeituraParaLembretes } from '../../lembretes/domain/portas';

/** RN-LEM-02: vencimento lido da fatura importada. */
export const leituraParaLembretes: Pick<LeituraParaLembretes<Conexao>, 'vencimentosImportados'> = {
  async vencimentosImportados(cx, usuarioId, de, ate) {
    const linhas = await consultar<{ meio_pagamento_id: number; data_vencimento: string }>(
      cx,
      `SELECT meio_pagamento_id, to_char(data_vencimento, 'YYYY-MM-DD') AS data_vencimento FROM fatura
       WHERE usuario_id = $1
         AND data_vencimento BETWEEN to_date($2, 'YYYY-MM-DD') AND to_date($3, 'YYYY-MM-DD')
       ORDER BY fatura.data_vencimento, id`,
      [usuarioId, de, ate],
    );
    return linhas.map((l) => ({ meioId: l.meio_pagamento_id, venceEm: l.data_vencimento }));
  },
};
