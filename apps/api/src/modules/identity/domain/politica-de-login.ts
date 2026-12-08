import type { Usuario } from './usuario';

export const MAX_FALHAS = 5;
export const DURACAO_BLOQUEIO_MS = 900_000;

/** RN-USR-10: bloqueio temporário ativo enquanto `agora < bloqueadoAte`. */
export function bloqueioTemporario(
  u: Pick<Usuario, 'bloqueadoAte'>,
  agora: Date,
): { segundosRestantes: number } | null {
  if (u.bloqueadoAte === null || agora.getTime() >= u.bloqueadoAte.getTime()) return null;
  return { segundosRestantes: Math.ceil((u.bloqueadoAte.getTime() - agora.getTime()) / 1000) };
}

/** Estado de falhas depois de mais uma senha errada (RN-USR-10). */
export function aposFalha(
  u: Pick<Usuario, 'falhasLogin'>,
  agora: Date,
): { falhasLogin: number; bloqueadoAte: Date | null; bloqueou: boolean } {
  const falhas = u.falhasLogin + 1;
  if (falhas >= MAX_FALHAS) {
    return { falhasLogin: 0, bloqueadoAte: new Date(agora.getTime() + DURACAO_BLOQUEIO_MS), bloqueou: true };
  }
  return { falhasLogin: falhas, bloqueadoAte: null, bloqueou: false };
}
