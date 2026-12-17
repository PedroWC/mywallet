import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import type { RefreshToken, RepositorioRefreshTokens, SessaoAtivaLinha } from '../domain/repositorios';

type Linha = {
  id: number;
  usuario_id: number;
  familia_id: string;
  token_hash: string;
  expira_em: Date;
  usado_em: Date | null;
  revogado_em: Date | null;
  user_agent: string | null;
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

export class RefreshTokenRepositorioPostgres implements RepositorioRefreshTokens {
  constructor(private readonly cx: Conexao) {}

  async criar(d: {
    usuarioId: number;
    familiaId: string;
    tokenHash: string;
    expiraEm: Date;
    userAgent: string | null;
    ip: string | null;
  }): Promise<void> {
    await executar(
      this.cx,
      `INSERT INTO refresh_token (usuario_id, familia_id, token_hash, expira_em, user_agent, ip)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [d.usuarioId, d.familiaId, d.tokenHash, d.expiraEm, normalizarUserAgent(d.userAgent), d.ip],
    );
  }

  async buscarPorHash(hash: string): Promise<RefreshToken | null> {
    const [l] = await consultar<Linha>(
      this.cx,
      `SELECT id, usuario_id, familia_id, token_hash, expira_em, usado_em, revogado_em, user_agent
       FROM refresh_token WHERE token_hash = $1`,
      [hash],
    );
    if (!l) return null;
    return {
      id: l.id,
      usuarioId: l.usuario_id,
      familiaId: l.familia_id,
      tokenHash: l.token_hash,
      expiraEm: l.expira_em,
      usadoEm: l.usado_em,
      revogadoEm: l.revogado_em,
      userAgent: l.user_agent,
    };
  }

  async consumir(id: number, agora: Date): Promise<boolean> {
    const n = await executar(
      this.cx,
      `UPDATE refresh_token SET usado_em = $1
       WHERE id = $2 AND usado_em IS NULL AND revogado_em IS NULL`,
      [agora, id],
    );
    return n > 0;
  }

  async revogarFamilia(familiaId: string, agora: Date): Promise<number> {
    return executar(
      this.cx,
      'UPDATE refresh_token SET revogado_em = $1 WHERE familia_id = $2 AND revogado_em IS NULL',
      [agora, familiaId],
    );
  }

  async revogarTodasDoUsuario(
    usuarioId: number,
    agora: Date,
    exceto?: { familiaId: string },
  ): Promise<number> {
    return executar(
      this.cx,
      `UPDATE refresh_token SET revogado_em = $1
       WHERE usuario_id = $2 AND revogado_em IS NULL
         AND ($3::text IS NULL OR familia_id <> $3::text)`,
      [agora, usuarioId, exceto?.familiaId ?? null],
    );
  }

  async excluirDoUsuario(usuarioId: number): Promise<void> {
    await executar(this.cx, 'DELETE FROM refresh_token WHERE usuario_id = $1', [usuarioId]);
  }

  async listarAtivasDoUsuario(usuarioId: number, agora: Date): Promise<SessaoAtivaLinha[]> {
    const r = await consultar<{
      familia_id: string;
      criada_em: Date;
      ultimo_uso_em: Date;
      user_agent: string | null;
    }>(
      this.cx,
      `SELECT t.familia_id, t.criado_em AS ultimo_uso_em, t.user_agent,
              (SELECT MIN(x.criado_em) FROM refresh_token x WHERE x.familia_id = t.familia_id) AS criada_em
       FROM refresh_token t
       WHERE t.usuario_id = $1 AND t.usado_em IS NULL AND t.revogado_em IS NULL
         AND t.expira_em > $2
       ORDER BY t.criado_em DESC, t.id DESC`,
      [usuarioId, agora],
    );
    return r.map((l) => ({
      familiaId: l.familia_id,
      criadaEm: l.criada_em,
      ultimoUsoEm: l.ultimo_uso_em,
      userAgent: l.user_agent,
    }));
  }

  async revogarFamiliaDoUsuario(usuarioId: number, familiaId: string, agora: Date): Promise<number> {
    // Só família com token vivo (mesmo critério da listagem); expirada ou já encerrada = 0.
    const viva = await consultar(
      this.cx,
      `SELECT 1 FROM refresh_token
       WHERE usuario_id = $1 AND familia_id = $2
         AND usado_em IS NULL AND revogado_em IS NULL AND expira_em > $3
       LIMIT 1`,
      [usuarioId, familiaId, agora],
    );
    if (viva.length === 0) return 0;
    return executar(
      this.cx,
      `UPDATE refresh_token SET revogado_em = $1
       WHERE usuario_id = $2 AND familia_id = $3 AND revogado_em IS NULL`,
      [agora, usuarioId, familiaId],
    );
  }
}
