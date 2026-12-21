import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { textos } from '../lib/textos';
import { Icone } from './Icone';

const FOCAVEIS = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const CAMPOS = 'input:not([type="hidden"]), select, textarea';

export interface FolhaProps {
  /** Vira o nome do diálogo (`aria-labelledby`) e o título visível. */
  titulo: string;
  onFechar(): void;
  /** Área rolável do diálogo. */
  children: ReactNode;
  /** Fixo embaixo, fora da área rolável (Salvar e Cancelar): o teclado virtual não o esconde. */
  rodape?: ReactNode;
  /** Padrão: o primeiro campo; sem campo, o título. */
  focoInicial?: RefObject<HTMLElement>;
  /** Padrão `true`: ao fechar, o foco volta a quem abriu a folha. */
  devolverFoco?: boolean;
  /** `largo` mantém a largura de 48 rem da folha de lançamento em tela larga. */
  tamanho?: 'padrao' | 'largo';
}

/** Marca como inerte tudo que está no `body` fora da folha e devolve a função que desfaz só o que marcou. */
function inertizarFundo(portal: HTMLElement): () => void {
  const marcados: HTMLElement[] = [];
  for (const el of Array.from(document.body.children)) {
    if (el === portal || !(el instanceof HTMLElement) || el.hasAttribute('inert')) continue;
    el.setAttribute('inert', '');
    marcados.push(el);
  }
  return () => {
    for (const el of marcados) el.removeAttribute('inert');
  };
}

/** Altura e deslocamento da área realmente visível (o teclado virtual a encolhe). */
function useAreaVisivel(): { top: number; height: number } | null {
  const [area, setArea] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const medir = () => setArea({ top: vv.offsetTop, height: vv.height });
    medir();
    vv.addEventListener('resize', medir);
    vv.addEventListener('scroll', medir);
    return () => {
      vv.removeEventListener('resize', medir);
      vv.removeEventListener('scroll', medir);
    };
  }, []);
  return area;
}

/**
 * Diálogo modal em portal no `body`. Abaixo de 1024 px é uma folha inferior; a partir dele, um diálogo
 * centralizado. Prende o foco, fecha com Escape, deixa o fundo inerte e devolve o foco a quem abriu.
 */
export function Folha({
  titulo,
  onFechar,
  children,
  rodape,
  focoInicial,
  devolverFoco = true,
  tamanho = 'padrao',
}: FolhaProps) {
  const idTitulo = useId();
  const ref = useRef<HTMLDivElement>(null);
  const tituloRef = useRef<HTMLHeadingElement>(null);
  // Quem tinha o foco ao montar é quem abriu a folha.
  const origem = useRef<Element | null>(typeof document === 'undefined' ? null : document.activeElement);
  const [portal] = useState(() => {
    return document.createElement('div');
  });
  const area = useAreaVisivel();

  // Layout effect: o portal entra no documento antes dos efeitos dos filhos (que focam campos).
  useLayoutEffect(() => {
    // Acrescenta no efeito (não no estado inicial): no StrictMode o efeito monta, desmonta e monta de novo,
    // e o portal removido na limpeza precisa voltar ao `body`.
    document.body.appendChild(portal);
    const desfazer = inertizarFundo(portal);
    const rolagem = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      desfazer();
      document.body.style.overflow = rolagem;
      portal.remove();
      const o = origem.current;
      if (devolverFoco && o instanceof HTMLElement && o.isConnected) o.focus();
    };
  }, [portal, devolverFoco]);

  useEffect(() => {
    const dialogo = ref.current;
    if (!dialogo || dialogo.contains(document.activeElement)) return;
    const alvo = focoInicial?.current ?? dialogo.querySelector<HTMLElement>(CAMPOS) ?? tituloRef.current;
    alvo?.focus();
  }, [focoInicial]);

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

  // Com o teclado virtual aberto, o campo focado é trazido para a parte visível da área rolável.
  function aoFocar(e: React.FocusEvent<HTMLDivElement>) {
    const alvo = e.target;
    if (alvo instanceof HTMLElement && alvo.matches(CAMPOS)) {
      setTimeout(() => alvo.scrollIntoView?.({ block: 'nearest' }), 150);
    }
  }

  const larguraDoDialogo = tamanho === 'largo' ? 'max-w-3xl lg:max-w-3xl' : 'lg:max-w-lg';
  return createPortal(
    <div
      className="fixed inset-x-0 z-20 flex items-end justify-center bg-texto/40 lg:items-center lg:p-4"
      style={area ? { top: area.top, height: area.height } : { top: 0, bottom: 0 }}
    >
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        onKeyDown={aoTeclar}
        onFocus={aoFocar}
        className={`flex max-h-[94dvh] w-full max-w-3xl flex-col rounded-t-[28px] bg-superficie text-texto lg:rounded-3xl ${larguraDoDialogo}`}
      >
        <div className="px-4 pt-4">
          <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-linha lg:hidden" />
          <div className="mb-3 flex items-center justify-between">
            <h2 id={idTitulo} ref={tituloRef} tabIndex={-1} className="text-lg font-bold outline-none">
              {titulo}
            </h2>
            <button
              type="button"
              aria-label={textos.folha.fechar}
              onClick={onFechar}
              className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-texto-2 hover:bg-fundo"
            >
              <Icone nome="fechar" />
            </button>
          </div>
        </div>
        <div data-folha-rolavel className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
          {children}
        </div>
        {rodape && (
          <div
            data-folha-rodape
            className="flex flex-wrap items-center justify-end gap-2 border-t border-linha px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
          >
            {rodape}
          </div>
        )}
        {!rodape && <div className="pb-[env(safe-area-inset-bottom)]" />}
      </div>
    </div>,
    portal,
  );
}
