import type { Papel } from './usuario';

export interface LimitesDoToken {
  porMinuto: number;
  porDia: number;
}

const LIMITES_COMUNS: LimitesDoToken = { porMinuto: 20, porDia: 300 };

/** Padrão por papel (RN-USR-13, RN-PAP-06). Só o ADMIN tem teto maior; o ajuste individual vale sobre todos. */
export const LIMITES_PADRAO_TOKEN: Record<Papel, LimitesDoToken> = {
  USER: LIMITES_COMUNS,
  SUPORTE: LIMITES_COMUNS,
  FINANCEIRO: LIMITES_COMUNS,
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
