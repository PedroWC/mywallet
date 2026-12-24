import type { ContadorDeTaxa } from '../application/contador-de-taxa';

/** Contador por processo: testes e ferramentas. Em produção vale o do banco (E2). */
export class ContadorDeTaxaEmMemoria implements ContadorDeTaxa {
  // Ordem de inserção = ordem de início da janela (a chave renovada volta para o fim).
  private readonly janelas = new Map<string, { inicio: number; total: number }>();

  /** `maxChaves`: ao estourar, a chave mais antiga é despejada. */
  constructor(private readonly maxChaves = 10_000) {}

  async somar(chave: string, janelaMs: number, agora: number) {
    let j = this.janelas.get(chave);
    if (!j || agora - j.inicio >= janelaMs) {
      this.janelas.delete(chave);
      while (this.janelas.size >= this.maxChaves) {
        const maisAntiga = this.janelas.keys().next().value;
        if (maisAntiga === undefined) break;
        this.janelas.delete(maisAntiga);
      }
      j = { inicio: agora, total: 0 };
      this.janelas.set(chave, j);
    }
    j.total += 1;
    return { total: j.total, restanteMs: j.inicio + janelaMs - agora };
  }
}
