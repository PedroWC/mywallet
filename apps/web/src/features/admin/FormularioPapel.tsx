import type { Papel, UsuarioAdminDto } from '@extrato/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { textos } from '../../lib/textos';

export const ORDEM_DOS_PAPEIS: readonly Papel[] = ['USER', 'SUPORTE', 'FINANCEIRO', 'ADMIN'];

/** S-23: escolhe o papel da conta. Esc cancela; o foco entra na opção marcada. */
export function FormularioPapel({
  usuario,
  ocupado,
  onSalvar,
  onFechar,
}: {
  usuario: UsuarioAdminDto;
  ocupado: boolean;
  onSalvar(papel: Papel): void;
  onFechar(): void;
}) {
  const [papel, setPapel] = useState<Papel>(usuario.papel);
  const marcado = useRef<HTMLInputElement>(null);
  useEffect(() => marcado.current?.focus(), []);

  function enviar(e: FormEvent) {
    e.preventDefault();
    onSalvar(papel);
  }

  return (
    <form
      onSubmit={enviar}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !ocupado) onFechar();
      }}
      className="flex flex-col gap-3 rounded-2xl border border-linha p-3"
    >
      <fieldset className="flex flex-col gap-1" disabled={ocupado}>
        <legend className="mb-2 font-semibold">{textos.admin.papelDe(usuario.nome)}</legend>
        {ORDEM_DOS_PAPEIS.map((p) => (
          <label key={p} className="flex min-h-11 items-start gap-3 py-2">
            <input
              ref={p === usuario.papel ? marcado : undefined}
              type="radio"
              name={`papel-${usuario.id}`}
              value={p}
              checked={papel === p}
              onChange={() => setPapel(p)}
              className="mt-0.5 size-5 shrink-0 accent-marca"
            />
            <span className="flex flex-col">
              <span className="font-medium">{textos.admin.papeis[p]}</span>
              <span className="text-sm text-texto-2">{textos.admin.papelExplicado[p]}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex gap-2">
        <button type="submit" className={BOTAO_PRIMARIO} disabled={ocupado}>
          {textos.admin.salvarPapel}
        </button>
        <button type="button" className={BOTAO_SECUNDARIO} disabled={ocupado} onClick={onFechar}>
          {textos.admin.cancelar}
        </button>
      </div>
    </form>
  );
}
