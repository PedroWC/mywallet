import { useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { textos } from '../../lib/textos';

/** Mostra um link de uso único e o copia para a área de transferência. */
export function LinkCopiavel({ link }: { link: string }) {
  const [estado, setEstado] = useState<'inicial' | 'copiado' | 'falhou'>('inicial');

  async function copiar() {
    try {
      await navigator.clipboard.writeText(link);
      setEstado('copiado');
    } catch {
      setEstado('falhou');
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <code className="select-all break-all rounded-md bg-slate-100 p-2 text-sm dark:bg-slate-800">
        {link}
      </code>
      <button type="button" className={BOTAO_PRIMARIO} onClick={() => void copiar()}>
        {textos.admin.copiarLink}
      </button>
      {estado === 'copiado' && <Aviso tom="sucesso">{textos.admin.linkCopiado}</Aviso>}
      {estado === 'falhou' && <Aviso tom="erro">{textos.admin.copiaFalhou}</Aviso>}
    </div>
  );
}
