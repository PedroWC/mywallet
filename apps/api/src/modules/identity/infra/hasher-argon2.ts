import type { HasherDeSenha } from '../domain/portas';

export class HasherArgon2 implements HasherDeSenha {
  gerar(senha: string): Promise<string> {
    return Bun.password.hash(senha, { algorithm: 'argon2id', memoryCost: 19456, timeCost: 2 });
  }

  verificar(senha: string, hash: string): Promise<boolean> {
    return Bun.password.verify(senha, hash);
  }
}
