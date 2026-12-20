import { type KeyboardEvent, useId, useRef } from 'react';
import type { OrigemFolha } from '../../app/provedores';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { Icone } from '../../components/Icone';
import { textos } from '../../lib/textos';
import { FormCriarDoItem } from '../faturas/FormCriarDoItem';
import { usePadroes } from './api';
import { paraDuplicar, paraEdicaoDaFila, paraEstornar } from './duplicar';
import { FormLancamento } from './FormLancamento';

const FOCAVEIS = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/** S-05: folha inferior modal de lançamento rápido. */
export function FolhaLancamento({
  onFechar,
  origem = null,
}: {
  onFechar(): void;
  /** Item de fatura a transformar em lançamento (HU-20 #2); sem ele, o lançamento rápido. */
  origem?: OrigemFolha | null;
}) {
  const idTitulo = useId();
  const { anunciar } = useAvisos();
  const ref = useRef<HTMLDivElement>(null);
  const padroes = usePadroes();
  const estornando = origem && 'estornarDe' in origem ? origem.estornarDe : null;
  const duplicando = origem && 'duplicarDe' in origem ? origem.duplicarDe : estornando;
  const doItem = origem && 'itemFatura' in origem ? origem : null;
  const daFila = origem && 'itemDaFila' in origem ? origem.itemDaFila : null;

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onFechar();
      return;
    }
    if (e.key !== 'Tab' || !ref.current) return;
    // Mantém o foco dentro do diálogo modal.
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

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-texto/40">
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={idTitulo}
        onKeyDown={aoTeclar}
        className="max-h-[94dvh] w-full max-w-3xl overflow-y-auto rounded-t-[28px] bg-superficie p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] text-texto"
      >
        <div aria-hidden="true" className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-linha" />
        <div className="mb-3 flex items-center justify-between">
          <h2 id={idTitulo} className="text-lg font-bold">
            {doItem
              ? textos.conferencia.criar
              : daFila
                ? textos.fila.tituloEditar
                : estornando
                  ? textos.lancamento.estornar
                  : duplicando
                    ? textos.lancamento.duplicar
                    : textos.lancamento.novo}
          </h2>
          <button
            type="button"
            aria-label={textos.lancamento.fechar}
            onClick={onFechar}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-texto-2 hover:bg-fundo"
          >
            <Icone nome="fechar" />
          </button>
        </div>
        {doItem ? (
          <FormCriarDoItem
            item={doItem.itemFatura}
            onCriado={() => {
              anunciar(textos.conferencia.criadoConferido);
              onFechar();
              doItem.aoConcluir?.();
            }}
          />
        ) : duplicando && padroes.isError ? (
          <div className="flex flex-col items-start gap-3">
            <Aviso tom="erro">{textos.estado.erro}</Aviso>
            <button type="button" className={BOTAO_PRIMARIO} onClick={() => void padroes.refetch()}>
              {textos.estado.tentarDeNovo}
            </button>
          </div>
        ) : duplicando && !padroes.data ? (
          <p aria-busy="true">{textos.estado.carregando}</p>
        ) : (
          <FormLancamento
            modo="novo"
            inicial={
              daFila
                ? paraEdicaoDaFila(daFila)
                : estornando && padroes.data
                  ? paraEstornar(estornando, padroes.data.hoje)
                  : duplicando && padroes.data
                    ? paraDuplicar(duplicando, padroes.data.hoje)
                    : undefined
            }
            {...(daFila
              ? {
                  itemDaFila: daFila,
                  onItemAtualizado: () => {
                    anunciar(textos.fila.atualizado);
                    onFechar();
                  },
                }
              : {})}
            onParcelado={() => {
              anunciar(textos.parcelas.salvo);
              onFechar();
            }}
            onGuardadoOffline={({ novo }) => {
              anunciar(textos.lancamento.offline.guardado);
              if (!novo) onFechar();
            }}
            onSalvo={(_l, { novo }) => {
              anunciar(textos.lancamento.salvo);
              if (!novo) onFechar();
            }}
          />
        )}
      </div>
    </div>
  );
}
