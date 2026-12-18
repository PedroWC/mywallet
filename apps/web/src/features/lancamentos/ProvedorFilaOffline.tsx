import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { criarArmazemIndexedDb } from '../../lib/fila-offline/armazem-indexeddb';
import { ContextoArmazemLocal } from '../../lib/fila-offline/armazem-local';
import { temCadastrosLocais } from '../../lib/fila-offline/cadastros-locais';
import { criarFila, type Fila, type ResultadoEnfileirar } from '../../lib/fila-offline/fila';
import type { ArmazemFila, ItemFila } from '../../lib/fila-offline/tipos';
import { invalidarFinanceiro } from '../../lib/invalidacao';
import { useApi, useControleSessao, useSessao } from '../auth/ProvedorSessao';
import type { CorpoLancamento } from './api';
import { novoUuid } from './useChaveIdempotencia';

export interface ValorFilaOffline {
  itens: ItemFila[];
  /** Aguardando envio (pendentes ou enviando), sem os que precisam de atenção. */
  pendentes: number;
  precisamAtencao: number;
  /** Itens parados há mais de 25 dias: a chave de idempotência está perto de expirar. */
  antigos: number;
  /** O aparelho consegue guardar a fila (IndexedDB utilizável). */
  disponivel: boolean;
  enfileirar(corpo: CorpoLancamento, chave?: string): Promise<ResultadoEnfileirar>;
  reenviar(id: string, ajustes?: { corpo?: CorpoLancamento; confirmarDuplicidade?: boolean }): Promise<void>;
  descartar(id: string): Promise<void>;
  /** Apaga fila e cadastros locais do usuário atual (logout manual, exclusão de conta). */
  apagarTudo(): Promise<void>;
  /** Há cópia local dos cadastros para lançar sem rede? */
  temCadastros(): Promise<boolean>;
}

const INERTE: ValorFilaOffline = {
  itens: [],
  pendentes: 0,
  precisamAtencao: 0,
  antigos: 0,
  disponivel: false,
  enfileirar: async () => ({ ok: false, motivo: 'INDISPONIVEL' }),
  reenviar: async () => {},
  descartar: async () => {},
  apagarTudo: async () => {},
  temCadastros: async () => false,
};

const Ctx = createContext<ValorFilaOffline>(INERTE);

/** Sem o provedor (ou sem sessão autenticada) a fila é inerte: `disponivel` é falso. */
export const useFilaOffline = (): ValorFilaOffline => useContext(Ctx);

const ESPERA_APOS_ENFILEIRAR_MS = 2000;
const ESPERA_MINIMA_MS = 1000;
const AVISO_MS = 25 * 86_400_000;

/**
 * Uma rodada por vez por usuário, também entre abas (CA-14). Sem Web Locks, a idempotência da chave
 * continua protegendo contra duplicidade.
 */
async function comTrava<T>(nome: string, fn: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  return locks ? locks.request(nome, fn) : fn();
}

export function ProvedorFilaOffline({ armazem, children }: { armazem?: ArmazemFila; children: ReactNode }) {
  const sessao = useSessao();
  const api = useApi();
  const controle = useControleSessao();
  const qc = useQueryClient();
  const usuarioId = sessao.status === 'autenticado' ? sessao.usuario.id : null;
  const armazemReal = useMemo(() => armazem ?? criarArmazemIndexedDb(), [armazem]);
  const [itens, setItens] = useState<ItemFila[]>([]);
  const [disponivel, setDisponivel] = useState(false);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fila: Fila | null = useMemo(
    () =>
      usuarioId === null
        ? null
        : criarFila({
            armazem: armazemReal,
            usuarioId,
            enviar: async (corpo, chave) => {
              await api.requisitar('/lancamentos', {
                metodo: 'POST',
                corpo,
                cabecalhos: { 'Idempotency-Key': chave },
              });
            },
            agora: () => new Date(),
            novoId: novoUuid,
            novaChave: novoUuid,
            // Trocou o usuário da sessão no meio da rodada: nada de A sai com o token de B.
            ativo: () => {
              const s = controle.obter();
              return s.status === 'autenticado' && s.usuario.id === usuarioId;
            },
          }),
    [usuarioId, armazemReal, api, controle],
  );

  const recarregar = useCallback(async () => {
    if (!fila) return [];
    try {
      const lista = await fila.listar();
      setItens(lista);
      return lista;
    } catch {
      return [];
    }
  }, [fila]);

  // Cada rodada lê o estado do armazém; a referência estável evita reagendar a cada render.
  const rodar = useRef<() => Promise<void>>(async () => {});
  const agendar = useCallback((lista: ItemFila[]) => {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = null;
    const proximas = lista
      .filter((i) => i.estado === 'PENDENTE' && i.proximaTentativaEm !== null)
      .map((i) => Date.parse(i.proximaTentativaEm ?? ''));
    if (proximas.length === 0) return;
    const espera = Math.max(Math.min(...proximas) - Date.now(), ESPERA_MINIMA_MS);
    temporizador.current = setTimeout(() => void rodar.current(), espera);
  }, []);

  rodar.current = async () => {
    if (!fila || usuarioId === null) return;
    // Sem rede declarada não há o que tentar; o evento `online` dispara de novo.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    let pausado = false;
    try {
      const resumo = await comTrava(`extrato-fila-${usuarioId}`, () => fila.enviarPendentes());
      pausado = resumo.pausadoPorSessao;
      if (resumo.enviados > 0) await invalidarFinanceiro(qc);
    } catch {
      // Armazém falhou no meio da rodada: os itens seguem guardados e a próxima rodada tenta de novo.
    }
    const lista = await recarregar();
    // Com a sessão expirada, não agenda: a fila volta a rodar quando o usuário entrar de novo.
    if (!pausado) agendar(lista);
  };

  useEffect(() => {
    setItens([]);
    setDisponivel(false);
    if (!fila) return;
    let ativo = true;
    void (async () => {
      const ok = await armazemReal.disponivel().catch(() => false);
      if (!ativo) return;
      setDisponivel(ok);
      if (ok) await rodar.current();
    })();
    const aoVoltarRede = () => void rodar.current();
    const aoVisivel = () => {
      if (document.visibilityState === 'visible') void rodar.current();
    };
    window.addEventListener('online', aoVoltarRede);
    document.addEventListener('visibilitychange', aoVisivel);
    return () => {
      ativo = false;
      window.removeEventListener('online', aoVoltarRede);
      document.removeEventListener('visibilitychange', aoVisivel);
      if (temporizador.current) clearTimeout(temporizador.current);
      temporizador.current = null;
    };
  }, [fila, armazemReal]);

  const valor = useMemo<ValorFilaOffline>(() => {
    if (!fila || usuarioId === null) return INERTE;
    const agora = Date.now();
    return {
      itens,
      pendentes: itens.filter((i) => i.estado !== 'ATENCAO').length,
      precisamAtencao: itens.filter((i) => i.estado === 'ATENCAO').length,
      antigos: itens.filter((i) => agora - Date.parse(i.criadoEm) > AVISO_MS).length,
      disponivel,
      async enfileirar(corpo, chave) {
        const r = await fila.enfileirar(corpo, chave);
        if (r.ok) {
          await recarregar();
          if (typeof navigator === 'undefined' || navigator.onLine !== false) {
            setTimeout(() => void rodar.current(), ESPERA_APOS_ENFILEIRAR_MS);
          }
        }
        return r;
      },
      async reenviar(id, ajustes) {
        await comTrava(`extrato-fila-${usuarioId}`, () => fila.reenviar(id, ajustes));
        await recarregar();
        void rodar.current();
      },
      async descartar(id) {
        await comTrava(`extrato-fila-${usuarioId}`, () => fila.descartar(id));
        await recarregar();
      },
      async apagarTudo() {
        await fila.apagarTudo();
        setItens([]);
      },
      temCadastros: () => temCadastrosLocais(armazemReal, usuarioId),
    };
  }, [fila, usuarioId, itens, disponivel, recarregar, armazemReal]);

  const local = useMemo(
    () => (usuarioId === null ? null : { armazem: armazemReal, usuarioId }),
    [usuarioId, armazemReal],
  );

  return (
    <ContextoArmazemLocal.Provider value={local}>
      <Ctx.Provider value={valor}>{children}</Ctx.Provider>
    </ContextoArmazemLocal.Provider>
  );
}
