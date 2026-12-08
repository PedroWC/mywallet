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
  verificar(token: string): Promise<{ usuarioId: number; papel: Papel; jti: string } | null>;
}

export interface MailSender {
  readonly disponivel: boolean;
  enviar(m: { para: string; assunto: string; texto: string }): Promise<void>;
}
