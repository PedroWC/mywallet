import type { Papel } from './usuario';

export interface Convite {
  readonly id: number;
  readonly email: string;
  readonly papel: Papel;
  readonly tokenHash: string;
  readonly expiraEm: Date;
  readonly criadoPor: number | null;
  readonly criadoEm: Date;
  readonly usadoEm: Date | null;
  readonly usuarioId: number | null;
  readonly revogadoEm: Date | null;
}

export type StatusConvite = 'PENDENTE' | 'ACEITO' | 'REVOGADO' | 'EXPIRADO';

export const VALIDADE_PADRAO_DIAS = 7;
export const VALIDADE_REDEFINICAO_MS = 3_600_000;

const DIA_MS = 86_400_000;

export function statusDoConvite(
  c: Pick<Convite, 'usadoEm' | 'revogadoEm' | 'expiraEm'>,
  agora: Date,
): StatusConvite {
  if (c.usadoEm !== null) return 'ACEITO';
  if (c.revogadoEm !== null) return 'REVOGADO';
  if (agora.getTime() >= c.expiraEm.getTime()) return 'EXPIRADO';
  return 'PENDENTE';
}

export function expiracaoDoConvite(agora: Date, dias: number): Date {
  return new Date(agora.getTime() + dias * DIA_MS);
}
