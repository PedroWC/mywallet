/** Um trabalho que não roda duas vezes ao mesmo tempo: chamado durante a execução, roda mais uma vez ao fim. */
export function umDeCadaVez(trabalho: () => Promise<void>): () => Promise<void> {
  let atual: Promise<void> | null = null;
  let proxima: Promise<void> | null = null;
  const iniciar = (): Promise<void> => {
    const minha = trabalho().finally(() => {
      if (atual === minha) atual = null;
    });
    atual = minha;
    return minha;
  };
  return () => {
    if (!atual) return iniciar();
    proxima ??= atual
      .catch(() => {})
      .then(() => {
        proxima = null;
        return iniciar();
      });
    return proxima;
  };
}

type Tarefa = { nome: string; aCadaMs: number; atrasoMs: number; rodar: () => Promise<void> };

/** Roda cada tarefa no seu ritmo. Falha vira aviso no log e nunca derruba o processo. */
export function agendar(
  tarefas: readonly Tarefa[],
  aviso: (mensagem: string, extra: Record<string, unknown>) => void,
): { parar(): void } {
  const timers = tarefas.flatMap((t) => {
    const rodar = () =>
      void t.rodar().catch((erro: unknown) =>
        aviso('falha na rotina de cobrança', {
          rotina: t.nome,
          erro: erro instanceof Error ? erro.name : 'desconhecido',
        }),
      );
    return [setTimeout(rodar, t.atrasoMs), setInterval(rodar, t.aCadaMs)];
  });
  for (const t of timers) t.unref();
  return {
    parar() {
      // Em Node e Bun, `clearTimeout` serve aos dois tipos.
      for (const t of timers) clearTimeout(t);
    },
  };
}
