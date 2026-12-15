import type { Conexao } from '../../../infra/oracle/conexao';
import type { RepositorioResetSenha, ResetSenha } from '../domain/repositorios';

export class ResetSenhaRepositorioOracle implements RepositorioResetSenha {
  constructor(private readonly cx: Conexao) {}

  async criar(d: { usuarioId: number; tokenHash: string; expiraEm: Date }): Promise<void> {
    await this.cx.execute(
      `INSERT INTO reset_senha_token (usuario_id, token_hash, expira_em)
       VALUES (:usuarioId, :tokenHash, :expiraEm)`,
      d,
    );
  }

  async invalidarPendentes(usuarioId: number, agora: Date): Promise<void> {
    await this.cx.execute(
      'UPDATE reset_senha_token SET usado_em = :agora WHERE usuario_id = :usuarioId AND usado_em IS NULL',
      { agora, usuarioId },
    );
  }

  async buscarPorHash(hash: string): Promise<ResetSenha | null> {
    const r = await this.cx.execute<{
      ID: number;
      USUARIO_ID: number;
      EXPIRA_EM: Date;
      USADO_EM: Date | null;
    }>('SELECT id, usuario_id, expira_em, usado_em FROM reset_senha_token WHERE token_hash = :hash', {
      hash,
    });
    const l = r.rows?.[0];
    return l ? { id: l.ID, usuarioId: l.USUARIO_ID, expiraEm: l.EXPIRA_EM, usadoEm: l.USADO_EM } : null;
  }

  async consumir(id: number, agora: Date): Promise<boolean> {
    const r = await this.cx.execute(
      'UPDATE reset_senha_token SET usado_em = :agora WHERE id = :id AND usado_em IS NULL',
      { agora, id },
    );
    return (r.rowsAffected ?? 0) > 0;
  }

  async excluirDoUsuario(usuarioId: number): Promise<void> {
    await this.cx.execute('DELETE FROM reset_senha_token WHERE usuario_id = :usuarioId', { usuarioId });
  }
}
