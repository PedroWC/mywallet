import { CODIGOS, type UsuarioAdminDto } from '@extrato/shared';
import { type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useExcluirUsuario } from './api';

const FOCAVEIS = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const BOTAO_SECUNDARIO =
  'min-h-11 rounded-md border border-slate-400 px-4 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';

/**
 * S-23: confirmação da exclusão definitiva de um usuário (RF-USR-07, HU-05 #6), digitando o e-mail
 * dele. Diálogo inline modal: foco no campo ao abrir, foco preso, Esc cancela.
 */
export function DialogoExcluirUsuario({ usuario, onFechar }: { usuario: UsuarioAdminDto; onFechar(): void }) {
  const excluir = useExcluirUsuario();
  const { anunciar } = useAvisos();
  const idTitulo = useId();
  const ref = useRef<HTMLDivElement>(null);
  const campo = useRef<HTMLInputElement>(null);
  const [email, setEmail] = useState('');
  const [erroCampo, setErroCampo] = useState<string | undefined>();
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    campo.current?.focus();
  }, []);

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onFechar();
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

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErroCampo(undefined);
    setErro(null);
    try {
      await excluir.mutateAsync({ id: usuario.id, email: email.trim() });
      anunciar(textos.admin.usuarioExcluidoAnuncio);
    } catch (falha) {
      if (falha instanceof ErroApi && falha.code === CODIGOS.CONFIRMACAO_INVALIDA) {
        setErroCampo(falha.erros[0]?.mensagem ?? textos.admin.emailNaoConfere);
        campo.current?.focus();
      } else if (falha instanceof ErroApi && falha.code === CODIGOS.ULTIMO_ADMIN) {
        setErro(textos.admin.ultimoAdmin);
      } else {
        setErro(mensagemDoErro(falha));
      }
    }
  }

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={idTitulo}
      onKeyDown={aoTeclar}
      className="flex flex-col gap-3 rounded-md border border-red-700 p-3"
    >
      <h2 id={idTitulo} className="text-base font-semibold">
        {textos.admin.tituloExclusao(usuario.nome)}
      </h2>
      <p>{textos.admin.avisoExclusao(usuario.nome)}</p>
      <form onSubmit={(e) => void enviar(e)} className="flex flex-col gap-3" noValidate>
        <CampoTexto
          ref={campo}
          rotulo={textos.admin.digiteEmail(usuario.nome)}
          type="email"
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          erro={erroCampo}
        />
        {erro && <Aviso tom="erro">{erro}</Aviso>}
        <div className="flex gap-2">
          <button type="submit" className={BOTAO_PRIMARIO} disabled={excluir.isPending}>
            {textos.admin.excluirDefinitivamente}
          </button>
          <button type="button" className={BOTAO_SECUNDARIO} onClick={onFechar}>
            {textos.admin.cancelar}
          </button>
        </div>
      </form>
    </div>
  );
}
