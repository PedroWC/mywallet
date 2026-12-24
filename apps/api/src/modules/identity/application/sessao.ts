import type { ErroDeNegocio } from '../../../shared-kernel';
import type { RepositoriosIdentity } from '../domain/repositorios';
import type { Usuario } from '../domain/usuario';
import type { DepsIdentity } from './deps';
import { faltaAceite } from './estado-do-cadastro';

export const REFRESH_TTL_MS = 2_592_000_000;

/**
 * Tolerância ao reapresentar um refresh token já consumido (RN-USR-11): a resposta da renovação pode se
 * perder (rede instável) ou duas abas renovarem juntas. Dentro da janela é retentativa legítima; depois
 * dela, é reuso e revoga a família. Risco aceito: token roubado reapresentado na janela também recebe sessão.
 */
export const JANELA_REUSO_REFRESH_MS = 20_000;

/** Recusa com efeito colateral (precisa de commit), por isso não é `falha`. A HTTP traduz em problem+json. */
export type Desfecho<T> = { tipo: 'SUCESSO'; valor: T } | { tipo: 'RECUSADO'; erro: ErroDeNegocio };

export const sucesso = <T>(valor: T): Desfecho<T> => ({ tipo: 'SUCESSO', valor });
export const recusado = <T = never>(erro: ErroDeNegocio): Desfecho<T> => ({ tipo: 'RECUSADO', erro });

/** `aceiteNecessario`: falta aceitar a versão vigente dos termos (RN-TER-02). */
export type UsuarioDaSessao = Pick<Usuario, 'id' | 'nome' | 'email' | 'papel'> & {
  aceiteNecessario: boolean;
};

export interface SessaoEmitida {
  accessToken: string;
  accessExpiraEm: Date;
  refreshToken: string;
  refreshExpiraEm: Date;
  usuario: UsuarioDaSessao;
}

/** Emite access token e refresh token; grava só o hash do refresh (RNF-03). */
export async function emitirSessao(
  repos: RepositoriosIdentity,
  deps: Pick<DepsIdentity<unknown>, 'relogio' | 'tokens' | 'jwt' | 'cadastro'>,
  usuario: Pick<Usuario, 'id' | 'nome' | 'email' | 'papel'>,
  familiaId: string,
  meta: { userAgent: string | null; ip: string | null },
): Promise<SessaoEmitida> {
  const refresh = deps.tokens.gerar();
  const refreshExpiraEm = new Date(deps.relogio.agora().getTime() + REFRESH_TTL_MS);
  await repos.refreshTokens.criar({
    usuarioId: usuario.id,
    familiaId,
    tokenHash: refresh.hash,
    expiraEm: refreshExpiraEm,
    userAgent: meta.userAgent,
    ip: meta.ip,
  });
  const access = await deps.jwt.emitir({ usuarioId: usuario.id, papel: usuario.papel });
  return {
    accessToken: access.token,
    accessExpiraEm: access.expiraEm,
    refreshToken: refresh.claro,
    refreshExpiraEm,
    usuario: {
      id: usuario.id,
      nome: usuario.nome,
      email: usuario.email,
      papel: usuario.papel,
      aceiteNecessario: await faltaAceite(repos, deps, usuario.id),
    },
  };
}
