import type { Auditor, EventoAuditoria } from '../../application/auditoria';
import type { Conexao } from './conexao';
import { executar } from './linhas';

export class AuditorPostgres implements Auditor {
  constructor(private readonly cx: Conexao) {}

  async registrar(e: EventoAuditoria): Promise<void> {
    await executar(
      this.cx,
      `INSERT INTO auditoria (ator_id, alvo_id, acao, entidade, entidade_id, detalhe, ip)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        e.atorId,
        e.alvoId ?? null,
        e.acao,
        e.entidade ?? null,
        e.entidadeId ?? null,
        e.detalhe === undefined ? null : JSON.stringify(e.detalhe),
        e.ip ?? null,
      ],
    );
  }
}
