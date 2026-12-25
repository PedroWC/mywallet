import { forwardRef, type InputHTMLAttributes, useId } from 'react';

export interface CampoTextoProps extends InputHTMLAttributes<HTMLInputElement> {
  rotulo: string;
  erro?: string | undefined;
  /** Texto de apoio sob o campo, lido com ele; o erro toma o lugar enquanto existir. */
  ajuda?: string;
  /** Símbolo fixo dentro do campo ("R$"); decorativo, o rótulo já diz o que é. */
  prefixo?: string;
}

export const CampoTexto = forwardRef<HTMLInputElement, CampoTextoProps>(function CampoTexto(
  { rotulo, erro, ajuda, prefixo, id, className, ...resto },
  ref,
) {
  const gerado = useId();
  const idCampo = id ?? gerado;
  const idErro = `${idCampo}-erro`;
  const idAjuda = `${idCampo}-ajuda`;
  const campo = (
    <input
      {...resto}
      ref={ref}
      id={idCampo}
      aria-invalid={erro ? true : undefined}
      aria-describedby={erro ? idErro : ajuda ? idAjuda : undefined}
      className={`min-h-11 rounded-xl border bg-superficie text-base text-texto ${
        prefixo ? 'w-full pr-3 pl-10' : 'px-3'
      } ${erro ? 'border-perigo' : 'border-campo'} ${className ?? ''}`}
    />
  );
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={idCampo} className="text-sm font-medium">
        {rotulo}
      </label>
      {prefixo ? (
        <span className="relative flex">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center font-mono text-texto-2"
          >
            {prefixo}
          </span>
          {campo}
        </span>
      ) : (
        campo
      )}
      {erro && (
        <p id={idErro} role="alert" className="text-sm text-perigo">
          {erro}
        </p>
      )}
      {!erro && ajuda && (
        <p id={idAjuda} className="text-sm text-texto-2">
          {ajuda}
        </p>
      )}
    </div>
  );
});
