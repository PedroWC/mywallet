const COR = { ok: 'bg-ok', alerta: 'bg-alerta', marca: 'bg-marca' } as const;

/** Barra fina empilhada; cada parte ocupa a fração `valor / total`. Decorativa. */
export function BarraProporcao({
  partes,
  total,
  className,
}: {
  partes: { valor: number; tom: 'ok' | 'alerta' | 'marca' }[];
  total: number;
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={`flex h-1.5 overflow-hidden rounded-full bg-linha ${className ?? ''}`.trim()}
    >
      {total > 0 &&
        partes
          .map((p, i) => ({ ...p, chave: `${p.tom}-${i}` }))
          .map((p) => (
            <span
              key={p.chave}
              className={`h-full ${COR[p.tom]}`}
              style={{ width: `${Math.min(100, Math.max(0, (p.valor / total) * 100))}%` }}
            />
          ))}
    </div>
  );
}
