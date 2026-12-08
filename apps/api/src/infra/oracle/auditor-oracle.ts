import type { Auditor, EventoAuditoria } from '../../application/auditoria';
import type { Conexao } from './conexao';

export class AuditorOracle implements Auditor {
  constructor(private readonly cx: Conexao) {}

  async registrar(e: EventoAuditoria): Promise<void> {
    await this.cx.execute(
      `INSERT INTO auditoria (ator_id, alvo_id, acao, entidade, entidade_id, detalhe, ip)
       VALUES (:atorId, :alvoId, :acao, :entidade, :entidadeId, :detalhe, :ip)`,
      {
        atorId: e.atorId,
        alvoId: e.alvoId ?? null,
        acao: e.acao,
        entidade: e.entidade ?? null,
        entidadeId: e.entidadeId ?? null,
        detalhe: e.detalhe === undefined ? null : JSON.stringify(e.detalhe),
        ip: e.ip ?? null,
      },
    );
  }
}
