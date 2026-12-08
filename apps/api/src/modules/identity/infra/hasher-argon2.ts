import type { HasherDeSenha } from '../domain/portas';

export class HasherArgon2 implements HasherDeSenha {
  gerar(senha: string): Promise<string> {
    return Bun.password.hash(senha, { algorithm: 'argon2id', memoryCost: 19456, timeCost: 2 });
  }

  /** Hash malformado (ou de algoritmo desconhecido) conta como senha errada. */
  async verificar(senha: string, hash: string): Promise<boolean> {
    try {
      return await Bun.password.verify(senha, hash);
    } catch {
      return false;
    }
  }
}
