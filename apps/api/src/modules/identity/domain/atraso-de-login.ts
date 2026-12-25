import { redeDoIp } from '../../../shared-kernel';

/** RN-USR-14 (D-10, M-06): atraso progressivo por par (e-mail, IP), sem travar a conta de ninguém. */

/** Falhas seguidas do mesmo par que passam sem atraso. */
export const FALHAS_SEM_ATRASO = 3;
export const ATRASO_MAXIMO_S = 900;

/** Segundos de espera depois da n-ésima falha seguida: 0 até a 3ª; 1, 2, 4, 8… s a partir da 4ª; teto de 15 min. */
export function atrasoAposFalhas(falhas: number): number {
  if (falhas <= FALHAS_SEM_ATRASO) return 0;
  return Math.min(2 ** (falhas - FALHAS_SEM_ATRASO - 1), ATRASO_MAXIMO_S);
}

/** Chave do par; o e-mail entra normalizado, exista ou não a conta (resposta igual nos dois casos). IPv6 conta pelo /64. */
export function chaveDeLogin(email: string, ip: string | null): string {
  return `${email.trim().toLowerCase()}|${ip === null ? 'sem-ip' : redeDoIp(ip)}`;
}
