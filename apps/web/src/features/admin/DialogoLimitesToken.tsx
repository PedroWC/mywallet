import { ajustarLimitesTokenSchema, type UsuarioAdminDto } from '@extrato/shared';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useAjustarLimitesToken } from './api';

const FOCAVEIS = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

type Campos = { porMinuto: string; porDia: string };

/** Campo vazio = sem ajuste (`null`, volta ao padrão do papel); o resto vai ao schema do servidor. */
function numeroOuNulo(texto: string): number | null {
  const t = texto.trim();
  return t === '' ? null : Number(t);
}

/**
 * S-23: ajusta o limite do token de API de um usuário (RN-USR-13). Diálogo inline modal: foco no
 * primeiro campo ao abrir, foco preso, Esc cancela.
 */
export function DialogoLimitesToken({ usuario, onFechar }: { usuario: UsuarioAdminDto; onFechar(): void }) {
  const ajustar = useAjustarLimitesToken();
  const { anunciar } = useAvisos();
  const idTitulo = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [erro, setErro] = useState<string | null>(null);
  const ajuste = usuario.limitesToken?.ajuste;
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors },
  } = useForm<Campos>({
    defaultValues: { porMinuto: String(ajuste?.porMinuto ?? ''), porDia: String(ajuste?.porDia ?? '') },
  });

  useEffect(() => {
    setFocus('porMinuto');
  }, [setFocus]);

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (!ajustar.isPending) onFechar();
      return;
    }
    if (e.key !== 'Tab' || !ref.current) return;
    const itens = [...ref.current.querySelectorAll<HTMLElement>(FOCAVEIS)].filter(
      (el) => !el.hasAttribute('disabled'),
    );
    const primeiro = itens[0];
    const ultimo = itens[itens.length - 1];
    if (!primeiro || !ultimo) return;
    if (e.shiftKey && document.activeElement === primeiro) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primeiro.focus();
    }
  }

  async function enviar(dados: Campos) {
    setErro(null);
    const valido = ajustarLimitesTokenSchema.safeParse({
      porMinuto: numeroOuNulo(dados.porMinuto),
      porDia: numeroOuNulo(dados.porDia),
    });
    if (!valido.success) {
      let primeiro: keyof Campos | null = null;
      for (const p of valido.error.issues) {
        const campo = p.path[0];
        if (campo !== 'porMinuto' && campo !== 'porDia') continue;
        setError(campo, { message: p.message });
        primeiro ??= campo;
      }
      if (primeiro) setFocus(primeiro);
      return;
    }
    try {
      await ajustar.mutateAsync({ id: usuario.id, ...valido.data });
      anunciar(textos.admin.limitesSalvos);
      onFechar();
    } catch (falha) {
      setErro(mensagemDoErro(falha));
    }
  }

  const efetivo = usuario.limitesToken?.efetivo;
  const padrao = usuario.papel === 'ADMIN' ? { min: 100, dia: 1000 } : { min: 20, dia: 300 };
  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={idTitulo}
      onKeyDown={aoTeclar}
      className="flex flex-col gap-3 rounded-2xl border border-linha p-3"
    >
      <h2 id={idTitulo} className="text-base font-semibold">
        {textos.admin.tituloLimites(usuario.nome)}
      </h2>
      {efetivo && <p>{textos.admin.limitesHoje(efetivo.porMinuto, efetivo.porDia)}</p>}
      <p className="text-sm">{textos.admin.limitesAjuda}</p>
      <form onSubmit={(e) => void handleSubmit(enviar)(e)} className="flex flex-col gap-3" noValidate>
        <CampoTexto
          rotulo={textos.admin.limitePorMinuto}
          type="number"
          inputMode="numeric"
          min={1}
          placeholder={String(padrao.min)}
          erro={errors.porMinuto?.message}
          {...register('porMinuto')}
        />
        <CampoTexto
          rotulo={textos.admin.limitePorDia}
          type="number"
          inputMode="numeric"
          min={1}
          placeholder={String(padrao.dia)}
          erro={errors.porDia?.message}
          {...register('porDia')}
        />
        {erro && <Aviso tom="erro">{erro}</Aviso>}
        <div className="flex gap-2">
          <button type="submit" className={BOTAO_PRIMARIO} disabled={ajustar.isPending}>
            {textos.admin.salvarLimites}
          </button>
          <button type="button" className={BOTAO_SECUNDARIO} disabled={ajustar.isPending} onClick={onFechar}>
            {textos.admin.cancelar}
          </button>
        </div>
      </form>
    </div>
  );
}
