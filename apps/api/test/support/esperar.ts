/**
 * Esperas por condição para testes de integração: nada de `sleep` com tempo chutado, que falha
 * quando a máquina está carregada.
 */

/** Repete `condicao` a cada `intervaloMs` até ela valer; lança se passar de `timeoutMs`. */
export async function aguardarAte(
  condicao: () => boolean | Promise<boolean>,
  o: { timeoutMs?: number; intervaloMs?: number } = {},
): Promise<void> {
  const timeoutMs = o.timeoutMs ?? 5000;
  const intervaloMs = o.intervaloMs ?? 10;
  const limite = Date.now() + timeoutMs;
  while (!(await condicao())) {
    if (Date.now() >= limite) throw new Error(`condição não atingida em ${timeoutMs} ms`);
    await new Promise((r) => setTimeout(r, intervaloMs));
  }
}

/**
 * Ponto de encontro: cada `chegar()` só resolve quando `n` chamadas chegaram. Se não chegarem em
 * `timeoutMs`, rejeita com `barreira: só X de N chegaram` (o teste falha rápido em vez de pendurar).
 */
export function criarBarreira(n: number, o: { timeoutMs?: number } = {}): { chegar(): Promise<void> } {
  const timeoutMs = o.timeoutMs ?? 5000;
  let chegaram = 0;
  let liberar!: () => void;
  const liberada = new Promise<void>((r) => {
    liberar = r;
  });
  return {
    async chegar() {
      chegaram++;
      if (chegaram >= n) liberar();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const estouro = new Promise<never>((_, rejeitar) => {
        timer = setTimeout(() => rejeitar(new Error(`barreira: só ${chegaram} de ${n} chegaram`)), timeoutMs);
      });
      try {
        await Promise.race([liberada, estouro]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
