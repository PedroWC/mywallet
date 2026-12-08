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
        className={`min-h-11 rounded-md border border-slate-400 bg-white px-3 text-base text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 dark:bg-slate-900 dark:text-slate-100 ${
          erro ? 'border-red-700' : ''
        } ${className ?? ''}`}
      />
      {erro && (
        <p id={idErro} className="text-sm text-red-700 dark:text-red-400">
          {erro}
        </p>
      )}
    </div>
  );
});
