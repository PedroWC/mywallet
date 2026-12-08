export const FORMATO_CHAVE_IDEMPOTENCIA = /^[A-Za-z0-9_-]{8,80}$/;

/** JSON com chaves ordenadas recursivamente, para hash estável do corpo. */
export function serializarCanonico(v: unknown): string {
  return JSON.stringify(ordenar(v));
}

function ordenar(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(ordenar);
  if (v !== null && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(
      Object.keys(o)
        .sort()
        .map((k) => [k, ordenar(o[k])]),
    );
  }
  return v;
}
