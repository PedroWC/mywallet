import type { GeradorDeTokens } from '../domain/portas';

export class TokensOpacos implements GeradorDeTokens {
  gerar(): { claro: string; hash: string } {
    const claro = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
    return { claro, hash: this.hash(claro) };
  }

  hash(claro: string): string {
    return new Bun.CryptoHasher('sha256').update(claro).digest('hex');
  }

  novaFamilia(): string {
    return crypto.randomUUID();
  }
}
