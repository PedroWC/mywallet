import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import type { RepositorioTokensApi } from '../domain/repositorios';
import type { EscopoTokenApi, TokenApi } from '../domain/token-api';

type Linha = {
  id: number;
  usuario_id: number;
  nome: string;
  prefixo: string;
  token_hash: string;
  escopos: string[];
  expira_em: Date;
  revogado_em: Date | null;
  ultimo_uso_em: Date | null;
  criado_em: Date;
};

const COLUNAS =
  'id, usuario_id, nome, prefixo, token_hash, escopos, expira_em, revogado_em, ultimo_uso_em, criado_em';

/** Só as colunas acima saem do banco; `escopos` já foi validado na escrita (CHECK + domínio). */
const paraTokenApi = (l: Linha): TokenApi => ({
  id: l.id,
  usuarioId: l.usuario_id,
  nome: l.nome,
  prefixo: l.prefixo,
  tokenHash: l.token_hash,
  escopos: l.escopos as EscopoTokenApi[],
  expiraEm: l.expira_em,
  revogadoEm: l.revogado_em,
  ultimoUsoEm: l.ultimo_uso_em,
  criadoEm: l.criado_em,
});

export class TokenApiRepositorioPostgres implements RepositorioTokensApi {
  constructor(private readonly cx: Conexao) {}

  async criar(d: {
    usuarioId: number;
    nome: string;
    prefixo: string;
    tokenHash: string;
    escopos: readonly EscopoTokenApi[];
    expiraEm: Date;
  }): Promise<TokenApi> {
    const [l] = await consultar<Linha>(
      this.cx,
      `INSERT INTO token_api (usuario_id, nome, prefixo, token_hash, escopos, expira_em)
       VALUES ($1, $2, $3, $4, $5::varchar[], $6)
       RETURNING ${COLUNAS}`,
      [d.usuarioId, d.nome, d.prefixo, d.tokenHash, [...d.escopos], d.expiraEm],
    );
    if (!l) throw new Error('INSERT em token_api não devolveu a linha');
    return paraTokenApi(l);
  }

  async buscarPorHash(hash: string): Promise<TokenApi | null> {
    const [l] = await consultar<Linha>(this.cx, `SELECT ${COLUNAS} FROM token_api WHERE token_hash = $1`, [
      hash,
    ]);
    return l ? paraTokenApi(l) : null;
  }

  async listarDoUsuario(usuarioId: number): Promise<TokenApi[]> {
    const linhas = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM token_api WHERE usuario_id = $1 ORDER BY criado_em DESC, id DESC`,
      [usuarioId],
    );
    return linhas.map(paraTokenApi);
  }

  async revogar(usuarioId: number, id: number, agora: Date): Promise<boolean> {
    const n = await executar(
      this.cx,
      `UPDATE token_api SET revogado_em = $3
       WHERE id = $2 AND usuario_id = $1 AND revogado_em IS NULL`,
      [usuarioId, id, agora],
    );
    return n > 0;
  }

  async revogarTodosDoUsuario(usuarioId: number, agora: Date): Promise<number> {
    return executar(
      this.cx,
      'UPDATE token_api SET revogado_em = $2 WHERE usuario_id = $1 AND revogado_em IS NULL',
      [usuarioId, agora],
    );
  }

  async registrarUso(id: number, agora: Date): Promise<void> {
    await executar(
      this.cx,
      `UPDATE token_api SET ultimo_uso_em = $2
       WHERE id = $1 AND (ultimo_uso_em IS NULL OR ultimo_uso_em < $2::timestamptz - interval '1 minute')`,
      [id, agora],
    );
  }
}
