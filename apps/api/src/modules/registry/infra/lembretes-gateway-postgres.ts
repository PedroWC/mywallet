import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar } from '../../../infra/postgres/linhas';
import type { LeituraParaLembretes } from '../../lembretes/domain/portas';

/** RN-LEM-02: cartões de crédito ativos com dia de vencimento. */
export const leituraParaLembretes: Pick<LeituraParaLembretes<Conexao>, 'cartoes'> = {
  async cartoes(cx, usuarioId) {
    const linhas = await consultar<{ id: number; nome: string; dia_vencimento: number }>(
      cx,
      `SELECT id, nome, dia_vencimento FROM meio_pagamento
       WHERE usuario_id = $1 AND tipo = 'CREDITO' AND ativo AND dia_vencimento IS NOT NULL
       ORDER BY id`,
      [usuarioId],
    );
    return linhas.map((l) => ({ id: l.id, nome: l.nome, diaVencimento: l.dia_vencimento }));
  },
};
