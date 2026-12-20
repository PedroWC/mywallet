import type { Pool } from '../../../infra/postgres/pool';
import type { Papel, StatusUsuario } from '../domain/usuario';

export type Acesso = {
  status: StatusUsuario;
  papel: Papel;
  /** Ajuste individual do admin para o token de API; `null` = padrão do papel. */
  limiteTokenMinuto: number | null;
  limiteTokenDia: number | null;
  /** M-07: access token emitido antes deste instante não vale mais; `null` = sem corte. */
  tokensValidosApos: Date | null;
};

/** Lê status, papel e limites atuais em conexão própria (usado pelo middleware a cada requisição). */
export async function consultarAcesso(pool: Pool, usuarioId: number): Promise<Acesso | null> {
  const r = await pool.query<{
    status: StatusUsuario;
    papel: Papel;
    limite_token_minuto: number | null;
    limite_token_dia: number | null;
    tokens_validos_apos: Date | null;
  }>(
    'SELECT status, papel, limite_token_minuto, limite_token_dia, tokens_validos_apos FROM usuario WHERE id = $1',
    [usuarioId],
  );
  const l = r.rows[0];
  if (!l) return null;
  return {
    status: l.status,
    papel: l.papel,
    limiteTokenMinuto: l.limite_token_minuto,
    limiteTokenDia: l.limite_token_dia,
    tokensValidosApos: l.tokens_validos_apos,
  };
}
