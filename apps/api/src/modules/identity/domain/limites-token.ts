import type { Papel } from './usuario';

export interface LimitesDoToken {
  porMinuto: number;
  porDia: number;
}

/** Padrão por papel (RN-USR-13). O administrador tem teto maior; o ajuste individual vale sobre ambos. */
export const LIMITES_PADRAO_TOKEN: Record<Papel, LimitesDoToken> = {
  USER: { porMinuto: 20, porDia: 300 },
  ADMIN: { porMinuto: 100, porDia: 1000 },
};

export interface AcessoParaLimites {
  papel: Papel;
  /** Ajuste individual feito pelo admin; `null` = usa o padrão do papel. */
  limiteTokenMinuto: number | null;
  limiteTokenDia: number | null;
}

export function limitesDoToken(a: AcessoParaLimites): LimitesDoToken {
  const padrao = LIMITES_PADRAO_TOKEN[a.papel];
  return { porMinuto: a.limiteTokenMinuto ?? padrao.porMinuto, porDia: a.limiteTokenDia ?? padrao.porDia };
}
