/** Esqueleto no formato do herói: linha de texto, bloco do valor e fileira de segmentos. */
export function EsqueletoMes() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4 pt-2">
      <div className="h-5 w-3/4 rounded-md bg-linha motion-safe:animate-pulse" />
      <div className="h-11 w-2/3 rounded-md bg-linha motion-safe:animate-pulse" />
      <div className="grid grid-cols-[repeat(15,minmax(0,1fr))] gap-1">
        {Array.from({ length: 15 }, (_, i) => `seg-${i}`).map((chave) => (
          <span key={chave} className="h-3 rounded-[3px] bg-linha motion-safe:animate-pulse" />
        ))}
      </div>
    </div>
  );
}
