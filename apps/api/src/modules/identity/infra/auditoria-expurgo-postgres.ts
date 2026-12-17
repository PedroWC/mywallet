import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { Conexao } from '../../../infra/postgres/conexao';
import { executar } from '../../../infra/postgres/linhas';
import type { ExpurgoAuditoria } from '../domain/repositorios';

/** Eventos cujo `detalhe` guarda o e-mail do convidado (`{ email, ... }`). */
const ACOES_COM_EMAIL = [
  ACOES_AUDITORIA.CONVITE_CRIADO,
  ACOES_AUDITORIA.CONVITE_REEMITIDO,
  ACOES_AUDITORIA.CONVITE_REVOGADO,
] as const;

export class AuditoriaExpurgoPostgres implements ExpurgoAuditoria {
  constructor(private readonly cx: Conexao) {}

  async anonimizarUsuario(usuarioId: number, email: string): Promise<void> {
    // Sem diferenciar caixa: um e-mail gravado com maiúsculas (dado digitado) também é anonimizado.
    await executar(
      this.cx,
      `UPDATE auditoria SET detalhe = NULL
       WHERE acao IN ($1, $2, $3) AND lower(detalhe ->> 'email') = lower($4)`,
      [...ACOES_COM_EMAIL, email],
    );
    // Só o ip DELE: eventos em que ele é o ator, ou sem ator e com ele como alvo (ex.: AUTH_LOGIN_FALHA).
    // O ip do admin em eventos que só têm o excluído como alvo (bloqueio, USUARIO_EXCLUIDO) é do admin e fica.
    await executar(
      this.cx,
      `UPDATE auditoria SET ip = NULL
       WHERE (ator_id = $1 OR (ator_id IS NULL AND alvo_id = $1)) AND ip IS NOT NULL`,
      [usuarioId],
    );
  }
}
