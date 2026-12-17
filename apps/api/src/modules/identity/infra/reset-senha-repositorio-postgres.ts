import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import type { RepositorioResetSenha, ResetSenha } from '../domain/repositorios';

export class ResetSenhaRepositorioPostgres implements RepositorioResetSenha {
  constructor(private readonly cx: Conexao) {}

  async criar(d: { usuarioId: number; tokenHash: string; expiraEm: Date }): Promise<void> {
    await executar(
      this.cx,
      'INSERT INTO reset_senha_token (usuario_id, token_hash, expira_em) VALUES ($1, $2, $3)',
      [d.usuarioId, d.tokenHash, d.expiraEm],
    );
  }

  async invalidarPendentes(usuarioId: number, agora: Date): Promise<void> {
    await executar(
      this.cx,
      'UPDATE reset_senha_token SET usado_em = $1 WHERE usuario_id = $2 AND usado_em IS NULL',
      [agora, usuarioId],
    );
  }

  async buscarPorHash(hash: string): Promise<ResetSenha | null> {
    const [l] = await consultar<{ id: number; usuario_id: number; expira_em: Date; usado_em: Date | null }>(
      this.cx,
      'SELECT id, usuario_id, expira_em, usado_em FROM reset_senha_token WHERE token_hash = $1',
      [hash],
    );
    return l ? { id: l.id, usuarioId: l.usuario_id, expiraEm: l.expira_em, usadoEm: l.usado_em } : null;
  }

  async consumir(id: number, agora: Date): Promise<boolean> {
    const n = await executar(
      this.cx,
      'UPDATE reset_senha_token SET usado_em = $1 WHERE id = $2 AND usado_em IS NULL',
      [agora, id],
    );
    return n > 0;
  }

  async excluirDoUsuario(usuarioId: number): Promise<void> {
    await executar(this.cx, 'DELETE FROM reset_senha_token WHERE usuario_id = $1', [usuarioId]);
  }
}
