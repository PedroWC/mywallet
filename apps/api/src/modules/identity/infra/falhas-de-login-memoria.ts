import { atrasoAposFalhas } from '../domain/atraso-de-login';
import type { FalhasDeLogin } from '../domain/portas';

type Estado = { falhas: number; liberaEm: number; ultimaEm: number };

/** Esquece o par depois deste tempo sem falha (o contador recomeça). */
const ESQUECER_APOS_MS = 3_600_000;

/**
 * Em memória, por processo: testes e CLI. Em produção vale `FalhasDeLoginPostgres` (E2, T2-O6).
 * Teto de chaves: ao estourar, a mais antiga é despejada.
 */
export class FalhasDeLoginEmMemoria implements FalhasDeLogin {
  private readonly estados = new Map<string, Estado>();

  constructor(private readonly maxChaves = 10_000) {}

  async segundosRestantes(chave: string, agora: Date): Promise<number> {
    const e = this.estados.get(chave);
    if (!e) return 0;
    const restanteMs = e.liberaEm - agora.getTime();
    return restanteMs > 0 ? Math.ceil(restanteMs / 1000) : 0;
  }

  async registrarFalha(chave: string, agora: Date): Promise<void> {
    const t = agora.getTime();
    const atual = this.estados.get(chave);
    const falhas = atual && t - atual.ultimaEm < ESQUECER_APOS_MS ? atual.falhas + 1 : 1;
    this.estados.delete(chave);
    while (this.estados.size >= this.maxChaves) {
      const maisAntiga = this.estados.keys().next().value;
      if (maisAntiga === undefined) break;
      this.estados.delete(maisAntiga);
    }
    this.estados.set(chave, { falhas, liberaEm: t + atrasoAposFalhas(falhas) * 1000, ultimaEm: t });
  }

  async zerar(chave: string): Promise<void> {
    this.estados.delete(chave);
  }
}
