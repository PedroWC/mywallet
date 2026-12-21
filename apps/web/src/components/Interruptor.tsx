import { useId } from 'react';

/** Liga e desliga uma opção. `role="switch"`; o rótulo e a descrição fazem parte do alvo de toque (≥ 44 px). */
export function Interruptor({
  rotulo,
  descricao,
  marcado,
  onChange,
  desabilitado = false,
}: {
  rotulo: string;
  descricao?: string;
  marcado: boolean;
  onChange(marcado: boolean): void;
  desabilitado?: boolean;
}) {
  const idDescricao = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={marcado}
      {...(descricao ? { 'aria-describedby': idDescricao } : {})}
      disabled={desabilitado}
      onClick={() => onChange(!marcado)}
      className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl py-2 text-left disabled:opacity-60"
    >
      <span className="flex flex-col">
        <span className="font-medium">{rotulo}</span>
        {descricao && (
          <span id={idDescricao} className="text-sm text-texto-2">
            {descricao}
          </span>
        )}
      </span>
      <span
        aria-hidden="true"
        className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
          marcado ? 'border-marca bg-marca' : 'border-campo bg-fundo'
        }`}
      >
        <span
          className={`inline-block size-5 rounded-full bg-superficie shadow transition-transform ${
            marcado ? 'translate-x-6' : 'translate-x-1'
          }`}
        />
      </span>
    </button>
  );
}
