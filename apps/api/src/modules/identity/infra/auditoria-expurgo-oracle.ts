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
    // `detalhe` é CLOB com CHECK IS JSON: JSON_VALUE funciona no 19c. Sem caixa: um e-mail gravado com
    // maiúsculas (dado antigo ou digitado) também é anonimizado.
    await this.cx.execute(
      `UPDATE auditoria SET detalhe = NULL
       WHERE acao IN (:a0, :a1, :a2) AND LOWER(JSON_VALUE(detalhe, '$.email')) = LOWER(:email)`,
      { a0: ACOES_COM_EMAIL[0], a1: ACOES_COM_EMAIL[1], a2: ACOES_COM_EMAIL[2], email },
    );
    // Só o ip DELE: eventos em que ele é o ator, ou sem ator e com ele como alvo (ex.: AUTH_LOGIN_FALHA).
    // O ip do admin em eventos que só têm o excluído como alvo (bloqueio, USUARIO_EXCLUIDO) é do admin e fica.
    await this.cx.execute(
      `UPDATE auditoria SET ip = NULL
       WHERE (ator_id = :usuarioId OR (ator_id IS NULL AND alvo_id = :usuarioId)) AND ip IS NOT NULL`,
      { usuarioId },
    );
  }
}
