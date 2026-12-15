import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { Conexao } from '../../../infra/oracle/conexao';
import type { ExpurgoAuditoria } from '../domain/repositorios';

/** Eventos cujo `detalhe` guarda o e-mail do convidado (`{ email, ... }`). */
const ACOES_COM_EMAIL = [
  ACOES_AUDITORIA.CONVITE_CRIADO,
  ACOES_AUDITORIA.CONVITE_REEMITIDO,
  ACOES_AUDITORIA.CONVITE_REVOGADO,
] as const;

export class AuditoriaExpurgoOracle implements ExpurgoAuditoria {
  constructor(private readonly cx: Conexao) {}

  async anonimizarUsuario(usuarioId: number, email: string): Promise<void> {
    // `detalhe` é CLOB com CHECK IS JSON: JSON_VALUE funciona no 19c.
    await this.cx.execute(
      `UPDATE auditoria SET detalhe = NULL
       WHERE acao IN (:a0, :a1, :a2) AND JSON_VALUE(detalhe, '$.email') = :email`,
      { a0: ACOES_COM_EMAIL[0], a1: ACOES_COM_EMAIL[1], a2: ACOES_COM_EMAIL[2], email },
    );
    await this.cx.execute(
      'UPDATE auditoria SET ip = NULL WHERE (ator_id = :usuarioId OR alvo_id = :usuarioId) AND ip IS NOT NULL',
      { usuarioId },
    );
  }
}
