import type { Papel } from './usuario';

export interface HasherDeSenha {
  gerar(senha: string): Promise<string>;
  verificar(senha: string, hash: string): Promise<boolean>;
}

export interface GeradorDeTokens {
  gerar(): { claro: string; hash: string };
  hash(claro: string): string;
  novaFamilia(): string;
}

export interface EmissorDeAccessToken {
  emitir(d: { usuarioId: number; papel: Papel }): Promise<{ token: string; expiraEm: Date }>;
  /** `emitidoEm` é o `iat` (segundos): M-07 compara com `tokens_validos_apos` do usuário. */
  verificar(token: string): Promise<{ usuarioId: number; papel: Papel; jti: string; emitidoEm: Date } | null>;
}
