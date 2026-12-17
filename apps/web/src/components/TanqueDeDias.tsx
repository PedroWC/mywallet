/** Um segmento por dia restante (no máximo 31). Decorativo: o número já aparece em texto. */
export function TanqueDeDias({ dias }: { dias: number }) {
  const n = Math.max(0, Math.min(31, Math.floor(dias)));
  return (
    <div
      aria-hidden="true"
      className="grid gap-1"
      style={{ gridTemplateColumns: `repeat(${Math.max(n, 1)}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: n }, (_, i) => `dia-${i}`).map((chave) => (
        <span key={chave} className="h-3 rounded-[3px] bg-ok" />
      ))}
    </div>
  );
}
