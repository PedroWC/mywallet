import { forwardRef, type InputHTMLAttributes, useId } from 'react';

export interface CampoTextoProps extends InputHTMLAttributes<HTMLInputElement> {
  rotulo: string;
  erro?: string | undefined;
}

export const CampoTexto = forwardRef<HTMLInputElement, CampoTextoProps>(function CampoTexto(
  { rotulo, erro, id, className, ...resto },
  ref,
) {
  const gerado = useId();
  const idCampo = id ?? gerado;
  const idErro = `${idCampo}-erro`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={idCampo} className="text-sm font-medium">
        {rotulo}
      </label>
      <input
        {...resto}
        ref={ref}
        id={idCampo}
        aria-invalid={erro ? true : undefined}
        aria-describedby={erro ? idErro : undefined}
        className={`min-h-11 rounded-xl border bg-superficie px-3 text-base text-texto ${
          erro ? 'border-perigo' : 'border-campo'
        } ${className ?? ''}`}
      />
      {erro && (
        <p id={idErro} role="alert" className="text-sm text-perigo">
          {erro}
        </p>
      )}
    </div>
  );
});
