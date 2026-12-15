import oracledb from 'oracledb';
import type { Conexao } from '../../../infra/oracle/conexao';
import type { Convite } from '../domain/convite';
import type { RepositorioConvites } from '../domain/repositorios';
import type { Papel } from '../domain/usuario';

const COLUNAS = `id, email, papel, token_hash, expira_em, criado_por, criado_em, usado_em,
  usuario_id, revogado_em`;

type Linha = {
  ID: number;
  EMAIL: string;
  PAPEL: Papel;
  TOKEN_HASH: string;
  EXPIRA_EM: Date;
  CRIADO_POR: number | null;
  CRIADO_EM: Date;
  USADO_EM: Date | null;
  USUARIO_ID: number | null;
  REVOGADO_EM: Date | null;
};

function paraConvite(l: Linha): Convite {
  return {
    id: l.ID,
    email: l.EMAIL,
    papel: l.PAPEL,
    tokenHash: l.TOKEN_HASH,
    expiraEm: l.EXPIRA_EM,
    criadoPor: l.CRIADO_POR,
    criadoEm: l.CRIADO_EM,
    usadoEm: l.USADO_EM,
    usuarioId: l.USUARIO_ID,
    revogadoEm: l.REVOGADO_EM,
  };
}

export class ConviteRepositorioOracle implements RepositorioConvites {
  constructor(private readonly cx: Conexao) {}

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
    const r = await this.cx.execute<{ id: number[] }>(
      `INSERT INTO convite (email, papel, token_hash, expira_em, criado_por)
       VALUES (:email, :papel, :tokenHash, :expiraEm, :criadoPor)
       RETURNING id INTO :id`,
      {
        email: d.email.toLowerCase(),
        papel: d.papel,
        tokenHash: d.tokenHash,
        expiraEm: d.expiraEm,
        criadoPor: d.criadoPor,
        id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      },
    );
    return this.porId((r.outBinds as { id: number[] }).id[0] as number);
  }

  async buscarPorId(id: number): Promise<Convite | null> {
    const r = await this.cx.execute<Linha>(`SELECT ${COLUNAS} FROM convite WHERE id = :id`, { id });
    const l = r.rows?.[0];
    return l ? paraConvite(l) : null;
  }

  async buscarPorTokenHash(hash: string): Promise<Convite | null> {
    const r = await this.cx.execute<Linha>(`SELECT ${COLUNAS} FROM convite WHERE token_hash = :hash`, {
      hash,
    });
    const l = r.rows?.[0];
    return l ? paraConvite(l) : null;
  }

  async existePendente(email: string, agora: Date, excetoId?: number): Promise<boolean> {
    const r = await this.cx.execute(
      `SELECT 1 FROM convite
       WHERE email = :email AND usado_em IS NULL AND revogado_em IS NULL AND expira_em > :agora
         AND (:excetoId IS NULL OR id <> :excetoId)
       FETCH FIRST 1 ROWS ONLY`,
      { email, agora, excetoId: excetoId ?? null },
    );
    return (r.rows?.length ?? 0) > 0;
  }

  async listar(): Promise<Convite[]> {
    const r = await this.cx.execute<Linha>(`SELECT ${COLUNAS} FROM convite ORDER BY criado_em DESC, id DESC`);
    return (r.rows ?? []).map(paraConvite);
  }

  async revogar(id: number, agora: Date): Promise<boolean> {
    const r = await this.cx.execute(
      'UPDATE convite SET revogado_em = :agora WHERE id = :id AND usado_em IS NULL AND revogado_em IS NULL',
      { agora, id },
    );
    return (r.rowsAffected ?? 0) > 0;
  }

  async reemitir(id: number, d: { tokenHash: string; expiraEm: Date }): Promise<Convite> {
    await this.cx.execute(
      `UPDATE convite SET token_hash = :tokenHash, expira_em = :expiraEm, revogado_em = NULL
       WHERE id = :id`,
      { tokenHash: d.tokenHash, expiraEm: d.expiraEm, id },
    );
    return this.porId(id);
  }

  async marcarUsado(id: number, usuarioId: number, agora: Date): Promise<boolean> {
    const r = await this.cx.execute(
      `UPDATE convite SET usado_em = :agora, usuario_id = :usuarioId
       WHERE id = :id AND usado_em IS NULL AND revogado_em IS NULL`,
      { agora, usuarioId, id },
    );
    return (r.rowsAffected ?? 0) > 0;
  }

  async excluirDoUsuario(usuarioId: number, email: string): Promise<void> {
    // `ck_convite_email_minusculo` já garante minúsculas; o LOWER protege a comparação se a regra mudar.
    await this.cx.execute(
      'DELETE FROM convite WHERE usuario_id = :usuarioId OR LOWER(email) = LOWER(:email)',
      {
        usuarioId,
        email,
      },
    );
  }
}
