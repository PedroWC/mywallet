import { useCallback, useMemo, useRef } from 'react';

/**
 * RNF-21: a mesma `Idempotency-Key` enquanto o corpo serializado for igual ao da última
 * tentativa (repetição após falha de rede); chave nova após sucesso (`renovar`) ou corpo diferente.
 */
export function useChaveIdempotencia(): { chavePara(corpo: unknown): string; renovar(): void } {
  const ultima = useRef<{ corpo: string; chave: string } | null>(null);
  const chavePara = useCallback((corpo: unknown) => {
    const serializado = JSON.stringify(corpo);
    if (ultima.current?.corpo !== serializado) {
      ultima.current = { corpo: serializado, chave: crypto.randomUUID() };
    }
    return ultima.current.chave;
  }, []);
  const renovar = useCallback(() => {
    ultima.current = null;
  }, []);
  return useMemo(() => ({ chavePara, renovar }), [chavePara, renovar]);
}
