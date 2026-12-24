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

/** M-06 / RN-USR-14: atraso progressivo por par (e-mail, IP). */
export interface FalhasDeLogin {
  /** Segundos que o par ainda precisa esperar (0 = pode tentar). */
  segundosRestantes(chave: string, agora: Date): Promise<number>;
  registrarFalha(chave: string, agora: Date): Promise<void>;
  zerar(chave: string): Promise<void>;
}

/** A4: confere a resposta do CAPTCHA. Falha fechada: qualquer problema no serviço devolve `false`. */
export interface VerificadorDeCaptcha {
  /** Chave pública, entregue à tela. */
  readonly chavePublica: string;
  verificar(token: string): Promise<boolean>;
}

export interface EmissorDeAccessToken {
  emitir(d: { usuarioId: number; papel: Papel }): Promise<{ token: string; expiraEm: Date }>;
  /** `emitidoEm` é o `iat` (segundos): M-07 compara com `tokens_validos_apos` do usuário. */
  verificar(token: string): Promise<{ usuarioId: number; papel: Papel; jti: string; emitidoEm: Date } | null>;
}
