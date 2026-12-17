import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar, type Parametro } from '../../../infra/postgres/linhas';
import type { Convite } from '../domain/convite';
import type { RepositorioConvites } from '../domain/repositorios';
import type { Papel } from '../domain/usuario';

const COLUNAS = `id, email, papel, token_hash, expira_em, criado_por, criado_em, usado_em,
  usuario_id, revogado_em`;

type Linha = {
  id: number;
  email: string;
  papel: Papel;
  token_hash: string;
  expira_em: Date;
  criado_por: number | null;
  criado_em: Date;
  usado_em: Date | null;
  usuario_id: number | null;
  revogado_em: Date | null;
};

function paraConvite(l: Linha): Convite {
  return {
    id: l.id,
    email: l.email,
    papel: l.papel,
    tokenHash: l.token_hash,
    expiraEm: l.expira_em,
    criadoPor: l.criado_por,
    criadoEm: l.criado_em,
    usadoEm: l.usado_em,
    usuarioId: l.usuario_id,
    revogadoEm: l.revogado_em,
  };
}

export class ConviteRepositorioPostgres implements RepositorioConvites {
  constructor(private readonly cx: Conexao) {}

  private async um(sql: string, params: Parametro[]): Promise<Convite | null> {
    const [l] = await consultar<Linha>(this.cx, sql, params);
    return l ? paraConvite(l) : null;
  }

  private async porId(id: number): Promise<Convite> {
    const c = await this.buscarPorId(id);
    if (!c) throw new Error(`Convite ${id} não encontrado`);
    return c;
  }

  async criar(d: {
    email: string;
    papel: Papel;
    tokenHash: string;
    expiraEm: Date;
    criadoPor: number;
  }): Promise<Convite> {
    const [l] = await consultar<Linha>(
      this.cx,
      `INSERT INTO convite (email, papel, token_hash, expira_em, criado_por)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${COLUNAS}`,
      [d.email.toLowerCase(), d.papel, d.tokenHash, d.expiraEm, d.criadoPor],
    );
    return paraConvite(l as Linha);
  }

  buscarPorId(id: number): Promise<Convite | null> {
    return this.um(`SELECT ${COLUNAS} FROM convite WHERE id = $1`, [id]);
  }

  buscarPorTokenHash(hash: string): Promise<Convite | null> {
    return this.um(`SELECT ${COLUNAS} FROM convite WHERE token_hash = $1`, [hash]);
  }

  async existePendente(email: string, agora: Date, excetoId?: number): Promise<boolean> {
    const r = await consultar(
      this.cx,
      `SELECT 1 FROM convite
       WHERE email = $1 AND usado_em IS NULL AND revogado_em IS NULL AND expira_em > $2
         AND ($3::integer IS NULL OR id <> $3::integer)
       LIMIT 1`,
      [email, agora, excetoId ?? null],
    );
    return r.length > 0;
  }

  async listar(): Promise<Convite[]> {
    const r = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM convite ORDER BY criado_em DESC, id DESC`,
    );
    return r.map(paraConvite);
  }

  async revogar(id: number, agora: Date): Promise<boolean> {
    const n = await executar(
      this.cx,
      'UPDATE convite SET revogado_em = $1 WHERE id = $2 AND usado_em IS NULL AND revogado_em IS NULL',
      [agora, id],
    );
    return n > 0;
  }

  async reemitir(id: number, d: { tokenHash: string; expiraEm: Date }): Promise<Convite> {
    await executar(
      this.cx,
      'UPDATE convite SET token_hash = $1, expira_em = $2, revogado_em = NULL WHERE id = $3',
      [d.tokenHash, d.expiraEm, id],
    );
    return this.porId(id);
  }

  async marcarUsado(id: number, usuarioId: number, agora: Date): Promise<boolean> {
    const n = await executar(
      this.cx,
      `UPDATE convite SET usado_em = $1, usuario_id = $2
       WHERE id = $3 AND usado_em IS NULL AND revogado_em IS NULL`,
      [agora, usuarioId, id],
    );
    return n > 0;
  }

  async excluirDoUsuario(usuarioId: number, email: string): Promise<void> {
    // `ck_convite_email_minusculo` já garante minúsculas; o lower protege a comparação se a regra mudar.
    await executar(this.cx, 'DELETE FROM convite WHERE usuario_id = $1 OR lower(email) = lower($2)', [
      usuarioId,
      email,
    ]);
  }
}
