import type { LancamentoDto } from '@extrato/shared';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  createContext,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { BrowserRouter } from 'react-router-dom';
import { ProvedorSessao } from '../features/auth/ProvedorSessao';
import { criarSessao } from '../features/auth/sessao';
import { ProvedorFilaOffline } from '../features/lancamentos/ProvedorFilaOffline';
import { criarClienteApi } from '../lib/api';
import type { Fetcher } from '../lib/fetcher';
import type { ItemFila } from '../lib/fila-offline/tipos';
import { ProvedorModoDiscreto } from '../lib/modo-discreto';
import { ProvedorTema } from '../lib/tema';
import { criarQueryClient } from './cliente-query';

export function Provedores({ children }: { children: ReactNode }) {
  const [client] = useState(criarQueryClient);
  const [{ sessao, cliente }] = useState(() => {
    const f: Fetcher = (...a) => fetch(...a);
    const s = criarSessao(f, '/api/v1', () => client.clear());
    return { sessao: s, cliente: criarClienteApi(s, f) };
  });
  return (
    <QueryClientProvider client={client}>
      <ProvedorSessao sessao={sessao} cliente={cliente}>
        <ProvedorTema>
          <ProvedorModoDiscreto>
            <ProvedorFilaOffline>
              <BrowserRouter>{children}</BrowserRouter>
            </ProvedorFilaOffline>
          </ProvedorModoDiscreto>
        </ProvedorTema>
      </ProvedorSessao>
    </QueryClientProvider>
  );
}

const FolhaLancamento = lazy(() =>
  import('../features/lancamentos/FolhaLancamento').then((m) => ({ default: m.FolhaLancamento })),
);

/** Item da fatura a transformar em lançamento (S-12/S-13): a folha mostra o formulário próprio. */
export interface ItemFaturaParaFolha {
  faturaId: number;
  itemId: number;
  data: string;
  descricao: string;
  /** Com sinal, como na fatura (crédito negativo). */
  valor: number;
  tipo: 'DESPESA' | 'ESTORNO';
}

export type OrigemFolha =
  | {
      itemFatura: ItemFaturaParaFolha;
      /** Chamado depois que o lançamento foi criado e a folha fechou. */
      aoConcluir?(): void;
    }
  /** RF-LAN-10: abre o formulário de novo lançamento preenchido a partir deste. */
  | { duplicarDe: LancamentoDto }
  /** T2-O3 F7: abre o estorno preenchido a partir desta despesa. */
  | { estornarDe: LancamentoDto }
  /** RF-LAN-13: edita um item da fila offline, mantendo a chave de idempotência. */
  | { itemDaFila: ItemFila };

interface ContextoFolha {
  abrir(origem?: OrigemFolha): void;
  /** A folha está aberta: o conteúdo atrás dela fica inerte. */
  aberta: boolean;
}

const ContextoFolhaLancamento = createContext<ContextoFolha>({ abrir: () => {}, aberta: false });

/** Abre a folha S-05 de qualquer tela autenticada. */
export const useFolhaLancamento = () => useContext(ContextoFolhaLancamento);

/**
 * Estado da folha de lançamento rápido. Ao fechar, devolve o foco a quem a abriu
 * (ou a `focoAoFechar`, quando a origem não é um elemento focável).
 */
export function ProvedorFolhaLancamento({
  children,
  focoAoFechar,
}: {
  children: ReactNode;
  focoAoFechar?(): void;
}) {
  const [aberta, setAberta] = useState(false);
  const origem = useRef<HTMLElement | null>(null);
  const [itemOrigem, setItemOrigem] = useState<OrigemFolha | null>(null);
  const abrir = useCallback((dados?: OrigemFolha) => {
    // `abrir` também serve de onClick: só aceita a origem quando ela tem o item da fatura.
    setItemOrigem(
      dados &&
        ('itemFatura' in dados || 'duplicarDe' in dados || 'estornarDe' in dados || 'itemDaFila' in dados)
        ? dados
        : null,
    );
    const ativo = document.activeElement;
    origem.current = ativo instanceof HTMLElement && ativo !== document.body ? ativo : null;
    setAberta(true);
  }, []);
  const devolverFoco = useRef(false);
  const fechar = useCallback(() => {
    devolverFoco.current = true;
    setAberta(false);
  }, []);
  // O foco só volta depois que o fundo deixou de ser inerte (um elemento `inert` não recebe foco).
  useEffect(() => {
    if (aberta || !devolverFoco.current) return;
    devolverFoco.current = false;
    const o = origem.current;
    const itemId = itemOrigem && 'itemFatura' in itemOrigem ? itemOrigem.itemFatura.itemId : undefined;
    const itemNaTela =
      itemId === undefined ? null : document.querySelector<HTMLElement>(`[data-item-fatura="${itemId}"]`);
    // O botão de origem pode ter sumido (o item deixou de ser pendente): o foco vai para o item.
    if (o?.isConnected) o.focus();
    else if (itemNaTela) itemNaTela.focus();
    else focoAoFechar?.();
  }, [aberta, focoAoFechar, itemOrigem]);
  const valor = useMemo(() => ({ abrir, aberta }), [abrir, aberta]);
  return (
    <ContextoFolhaLancamento.Provider value={valor}>
      {children}
      {aberta && (
        <Suspense fallback={null}>
          <FolhaLancamento onFechar={fechar} origem={itemOrigem} />
        </Suspense>
      )}
    </ContextoFolhaLancamento.Provider>
  );
}
