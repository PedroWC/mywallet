import type { FaturaParser } from './fatura-parser';

/** Escolhe o parser: específico do emissor (se suportar), senão o genérico (Q-01). */
export class ParserRegistry {
  constructor(
    private readonly especificos: FaturaParser[],
    private readonly generico: FaturaParser,
  ) {}

  escolher(emissor: string | null, texto: string): FaturaParser | null {
    if (emissor !== null) {
      const e = this.especificos.find((p) => p.emissor === emissor && p.suporta(texto));
      if (e) return e;
    }
    return this.generico.suporta(texto) ? this.generico : null;
  }
}
