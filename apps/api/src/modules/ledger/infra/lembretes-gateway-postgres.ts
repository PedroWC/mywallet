import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar } from '../../../infra/postgres/linhas';
import { Competencia } from '../../../shared-kernel';
import type { LeituraParaLembretes } from '../../lembretes/domain/portas';

/** RN-LEM-02 e RN-LEM-03: uso recente dos cartões e contas fixas. */
export const leituraParaLembretes: Pick<LeituraParaLembretes<Conexao>, 'cartoesUsadosDesde' | 'fixos'> = {
  async cartoesUsadosDesde(cx, usuarioId, desde) {
    const linhas = await consultar<{ meio_pagamento_id: number }>(
      cx,
      `SELECT DISTINCT meio_pagamento_id FROM lancamento
       WHERE usuario_id = $1 AND data_lancamento >= to_date($2, 'YYYY-MM-DD')
         AND meio_pagamento_id IS NOT NULL`,
      [usuarioId, desde],
    );
    return new Set(linhas.map((l) => l.meio_pagamento_id));
  },

  async fixos(cx, usuarioId) {
    const linhas = await consultar<{
      id: number;
      descricao: string;
      dia_mes: number;
      inicio: string;
      fim: string | null;
    }>(
      cx,
      `SELECT r.id, r.descricao, r.dia_mes, to_char(r.inicio_competencia, 'YYYY-MM-DD') AS inicio,
              to_char(r.fim_competencia, 'YYYY-MM-DD') AS fim
       FROM recorrencia r
       LEFT JOIN meio_pagamento m ON m.id = r.meio_pagamento_id AND m.usuario_id = r.usuario_id
       WHERE r.usuario_id = $1 AND r.ativa AND r.tipo = 'DESPESA' AND m.tipo IS DISTINCT FROM 'CREDITO'
       ORDER BY r.id`,
      [usuarioId],
    );
    return linhas.map((l) => ({
      id: l.id,
      nome: l.descricao,
      diaMes: l.dia_mes,
      inicio: Competencia.daData(l.inicio),
      fim: l.fim === null ? null : Competencia.daData(l.fim),
    }));
  },
};
