import type { Conexao } from '../../../infra/oracle/conexao';
import type { RefreshToken, RepositorioRefreshTokens, SessaoAtivaLinha } from '../domain/repositorios';

type Linha = {
  ID: number;
  USUARIO_ID: number;
  FAMILIA_ID: string;
  TOKEN_HASH: string;
  EXPIRA_EM: Date;
  USADO_EM: Date | null;
  REVOGADO_EM: Date | null;
  USER_AGENT: string | null;
};

/** Remove caracteres de controle (C0, DEL e C1) e corta em 300; vazio vira null. */
function normalizarUserAgent(ua: string | null): string | null {
  if (ua === null) return null;
  // Por pontos de código: o corte não parte um par substituto ao meio.
  const limpo = Array.from(ua)
    .filter((c) => {
      const n = c.codePointAt(0) ?? 0;
      return n >= 32 && n !== 127 && !(n >= 128 && n <= 159);
    })
    .join('')
    .trim();
  const cortado = Array.from(limpo).slice(0, 300).join('');
  return cortado === '' ? null : cortado;
}

export class RefreshTokenRepositorioOracle implements RepositorioRefreshTokens {
  constructor(private readonly cx: Conexao) {}

  async criar(d: {
    usuarioId: number;
    familiaId: string;
    tokenHash: string;
    expiraEm: Date;
    userAgent: string | null;
    ip: string | null;
  }): Promise<void> {
    await this.cx.execute(
      `INSERT INTO refresh_token (usuario_id, familia_id, token_hash, expira_em, user_agent, ip)
       VALUES (:usuarioId, :familiaId, :tokenHash, :expiraEm, :userAgent, :ip)`,
      {
        usuarioId: d.usuarioId,
        familiaId: d.familiaId,
        tokenHash: d.tokenHash,
        expiraEm: d.expiraEm,
        userAgent: normalizarUserAgent(d.userAgent),
        ip: d.ip,
      },
    );
  }

  async buscarPorHash(hash: string): Promise<RefreshToken | null> {
    const r = await this.cx.execute<Linha>(
      `SELECT id, usuario_id, familia_id, token_hash, expira_em, usado_em, revogado_em, user_agent
       FROM refresh_token WHERE token_hash = :hash`,
      { hash },
    );
    const l = r.rows?.[0];
    if (!l) return null;
    return {
      id: l.ID,
      usuarioId: l.USUARIO_ID,
      familiaId: l.FAMILIA_ID,
      tokenHash: l.TOKEN_HASH,
      expiraEm: l.EXPIRA_EM,
      usadoEm: l.USADO_EM,
      revogadoEm: l.REVOGADO_EM,
      userAgent: l.USER_AGENT,
    };
  }

  async consumir(id: number, agora: Date): Promise<boolean> {
    const r = await this.cx.execute(
      `UPDATE refresh_token SET usado_em = :agora
       WHERE id = :id AND usado_em IS NULL AND revogado_em IS NULL`,
      { agora, id },
    );
    return (r.rowsAffected ?? 0) > 0;
  }

  async revogarFamilia(familiaId: string, agora: Date): Promise<number> {
    const r = await this.cx.execute(
      'UPDATE refresh_token SET revogado_em = :agora WHERE familia_id = :familiaId AND revogado_em IS NULL',
      { agora, familiaId },
    );
    return r.rowsAffected ?? 0;
  }

  async revogarTodasDoUsuario(
    usuarioId: number,
    agora: Date,
    exceto?: { familiaId: string },
  ): Promise<number> {
    const r = await this.cx.execute(
      `UPDATE refresh_token SET revogado_em = :agora
       WHERE usuario_id = :usuarioId AND revogado_em IS NULL
         AND (:exceto IS NULL OR familia_id <> :exceto)`,
      { agora, usuarioId, exceto: exceto?.familiaId ?? null },
    );
    return r.rowsAffected ?? 0;
  }

  async excluirDoUsuario(usuarioId: number): Promise<void> {
    await this.cx.execute('DELETE FROM refresh_token WHERE usuario_id = :usuarioId', { usuarioId });
  }

  async listarAtivasDoUsuario(usuarioId: number, agora: Date): Promise<SessaoAtivaLinha[]> {
    const r = await this.cx.execute<{
      FAMILIA_ID: string;
      CRIADA_EM: Date;
      ULTIMO_USO_EM: Date;
      USER_AGENT: string | null;
    }>(
      `SELECT t.familia_id, t.criado_em AS ultimo_uso_em, t.user_agent,
              (SELECT MIN(x.criado_em) FROM refresh_token x WHERE x.familia_id = t.familia_id) AS criada_em
       FROM refresh_token t
       WHERE t.usuario_id = :usuarioId AND t.usado_em IS NULL AND t.revogado_em IS NULL
         AND t.expira_em > :agora
       ORDER BY t.criado_em DESC, t.id DESC`,
      { usuarioId, agora },
    );
    return (r.rows ?? []).map((l) => ({
      familiaId: l.FAMILIA_ID,
      criadaEm: l.CRIADA_EM,
      ultimoUsoEm: l.ULTIMO_USO_EM,
      userAgent: l.USER_AGENT,
    }));
  }

  async revogarFamiliaDoUsuario(usuarioId: number, familiaId: string, agora: Date): Promise<number> {
    // Só família com token vivo (mesmo critério da listagem); expirada ou já encerrada = 0.
    const viva = await this.cx.execute(
      `SELECT 1 FROM refresh_token
       WHERE usuario_id = :usuarioId AND familia_id = :familiaId
         AND usado_em IS NULL AND revogado_em IS NULL AND expira_em > :agora
       FETCH FIRST 1 ROWS ONLY`,
      { usuarioId, familiaId, agora },
    );
    if ((viva.rows?.length ?? 0) === 0) return 0;
    const r = await this.cx.execute(
      `UPDATE refresh_token SET revogado_em = :agora
       WHERE usuario_id = :usuarioId AND familia_id = :familiaId AND revogado_em IS NULL`,
      { agora, usuarioId, familiaId },
    );
    return r.rowsAffected ?? 0;
  }
}
