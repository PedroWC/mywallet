import { useCallback, useMemo, useRef } from 'react';

/**
 * UUID v4. `crypto.randomUUID` só existe em contexto seguro (HTTPS/localhost); em HTTP pela
 * rede local (ex.: teste no celular) é `undefined`, então cai em `getRandomValues`, que existe sempre.
 */
export function novoUuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = ((b[6] ?? 0) & 0x0f) | 0x40;
  b[8] = ((b[8] ?? 0) & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * RNF-21: a mesma `Idempotency-Key` enquanto o corpo serializado for igual ao da última
 * tentativa (repetição após falha de rede); chave nova após sucesso (`renovar`) ou corpo diferente.
 */
export function useChaveIdempotencia(): { chavePara(corpo: unknown): string; renovar(): void } {
  const ultima = useRef<{ corpo: string; chave: string } | null>(null);
  const chavePara = useCallback((corpo: unknown) => {
    const serializado = JSON.stringify(corpo);
    if (ultima.current?.corpo !== serializado) {
      ultima.current = { corpo: serializado, chave: novoUuid() };
    }
    return ultima.current.chave;
  }, []);
  const renovar = useCallback(() => {
    ultima.current = null;
  }, []);
  return useMemo(() => ({ chavePara, renovar }), [chavePara, renovar]);
}
