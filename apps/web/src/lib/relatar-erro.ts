import {
  type ErroClienteEntrada,
  LIMITES_ERRO_CLIENTE,
  normalizarRota,
  type OrigemErroCliente,
} from '@extrato/shared';

/** Chave da fila no `localStorage` e tamanho máximo (os mais antigos saem primeiro). */
export const CHAVE_FILA_ERROS = 'extrato:erros';
export const TAMANHO_MAXIMO_FILA = 20;
/** Teto de relatos por carregamento de página: um laço de erro não pode inundar a rede. */
export const TETO_POR_PAGINA = 10;
const URL_RELATO = '/api/v1/erros-cliente';

/** Falhas de rede, cancelamentos e ruído de navegador/extensões: não dizem nada sobre o app. */
const MENSAGENS_IGNORADAS = [
  /failed to fetch/i,
  /networkerror/i,
  /load failed/i,
  /aborterror/i,
  /the user aborted/i,
  /resizeobserver loop/i,
  /^script error\.?$/i,
];
const ORIGENS_DE_EXTENSAO = /^(chrome|moz|safari-web|safari)-extension:\/\//i;
const STATUS_IGNORADOS = new Set([0, 401, 403, 404, 409, 422, 429]);

export interface EntradaRelato {
  origem: OrigemErroCliente;
  mensagem: string;
  pilha?: string | undefined;
  requestId?: string | null | undefined;
  statusHttp?: number | undefined;
}

export interface DepsRelator {
  armazenamento: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  /** Devolve o status HTTP da resposta ou `null` se a rede falhou. Nunca lança. */
  enviar(corpo: ErroClienteEntrada): Promise<number | null>;
  agora(): Date;
  novoId(): string;
  rota(): string;
  versaoApp: string;
}

export interface Relator {
  relatar(entrada: EntradaRelato): void;
  reenviarPendentes(): Promise<void>;
}

function ignorar(e: EntradaRelato): boolean {
  if (e.statusHttp !== undefined && STATUS_IGNORADOS.has(e.statusHttp)) return true;
  if (MENSAGENS_IGNORADAS.some((re) => re.test(e.mensagem))) return true;
  const primeiraLinha = e.pilha?.split('\n').find((l) => l.trim() !== '') ?? '';
  return (
    ORIGENS_DE_EXTENSAO.test(primeiraLinha.trim()) ||
    /(chrome|moz|safari)-extension:\/\//i.test(e.pilha ?? '')
  );
}

function lerFila(a: DepsRelator['armazenamento']): ErroClienteEntrada[] {
  try {
    const bruto = a.getItem(CHAVE_FILA_ERROS);
    const lida: unknown = bruto === null ? [] : JSON.parse(bruto);
    return Array.isArray(lida) ? (lida as ErroClienteEntrada[]) : [];
  } catch {
    return [];
  }
}

function gravarFila(a: DepsRelator['armazenamento'], fila: ErroClienteEntrada[]): void {
  try {
    if (fila.length === 0) a.removeItem(CHAVE_FILA_ERROS);
    else a.setItem(CHAVE_FILA_ERROS, JSON.stringify(fila.slice(-TAMANHO_MAXIMO_FILA)));
  } catch {
    // Armazenamento cheio ou bloqueado: o relato é perdido, mas o app segue.
  }
}

/**
 * Relator de falhas do navegador (M-14). Grava o relato na fila local **antes** de enviar (uma falha que
 * derruba a página ainda é enviada no próximo carregamento); só tira da fila com resposta 2xx/4xx
 * (o servidor viu e não vai aceitar de outro jeito); 5xx e rede mantêm para reenviar depois.
 * Nada aqui lança: reportar nunca pode causar outra falha.
 */
export function criarRelator(d: DepsRelator): Relator {
  const vistos = new Set<string>();
  let enviadosNestaPagina = 0;
  let emAndamento = false;

  async function esvaziar(): Promise<void> {
    if (emAndamento) return; // trava de reentrância: um erro dentro do envio não dispara outro envio
    emAndamento = true;
    try {
      // Relê a fila a cada volta: relatos que chegam durante um envio entram na mesma rodada.
      const tentados = new Set<string>();
      for (;;) {
        const item = lerFila(d.armazenamento).find((x) => !tentados.has(x.id));
        if (item === undefined) break;
        tentados.add(item.id);
        const status = await d.enviar(item);
        if (status === null || status >= 500) break; // rede ou servidor fora: tenta de novo mais tarde
        gravarFila(
          d.armazenamento,
          lerFila(d.armazenamento).filter((x) => x.id !== item.id),
        );
      }
    } catch {
      // nunca propaga
    } finally {
      emAndamento = false;
    }
  }

  return {
    relatar(e) {
      try {
        if (ignorar(e) || enviadosNestaPagina >= TETO_POR_PAGINA) return;
        const mensagem = e.mensagem.slice(0, LIMITES_ERRO_CLIENTE.mensagem);
        const chave = `${e.origem}|${mensagem}|${e.pilha?.split('\n')[1] ?? e.pilha?.split('\n')[0] ?? ''}`;
        if (vistos.has(chave)) return;
        vistos.add(chave);
        enviadosNestaPagina += 1;
        const item: ErroClienteEntrada = {
          id: d.novoId(),
          origem: e.origem,
          mensagem,
          rota: normalizarRota(d.rota()),
          versaoApp: d.versaoApp,
          ocorridoEm: d.agora().toISOString(),
          // Erro de API: só código e request_id (nunca o corpo da resposta, pode ter dado financeiro).
          ...(e.origem === 'api'
            ? {}
            : e.pilha === undefined
              ? {}
              : { pilha: e.pilha.slice(0, LIMITES_ERRO_CLIENTE.pilha) }),
          ...(e.requestId ? { requestId: e.requestId } : {}),
          ...(e.statusHttp === undefined ? {} : { statusHttp: e.statusHttp }),
        };
        const fila = lerFila(d.armazenamento);
        fila.push(item);
        gravarFila(d.armazenamento, fila);
        void esvaziar();
      } catch {
        // nunca propaga
      }
    },
    reenviarPendentes: esvaziar,
  };
}

function novoUuid(): string {
  return globalThis.crypto.randomUUID();
}

async function enviarComFetch(corpo: ErroClienteEntrada): Promise<number | null> {
  try {
    // `fetch` cru e sem credenciais: não passa por `lib/api` (sem token, sem refresh, sem laço de 5xx).
    const r = await fetch(URL_RELATO, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
      keepalive: true,
      credentials: 'omit',
    });
    return r.status;
  } catch {
    return null;
  }
}

declare const __VERSAO_APP__: string | undefined;

let padrao: Relator | null = null;

/** Só para testes: troca o relator da página. */
export function definirRelatorPadrao(r: Relator | null): void {
  padrao = r;
}

function relatorPadrao(): Relator {
  padrao ??= criarRelator({
    armazenamento: window.localStorage,
    enviar: enviarComFetch,
    agora: () => new Date(),
    novoId: novoUuid,
    rota: () => window.location.pathname,
    versaoApp: typeof __VERSAO_APP__ === 'string' ? __VERSAO_APP__ : 'dev',
  });
  return padrao;
}

/** Relata uma falha com o relator da página (usado pelo ErrorBoundary e pelo gancho de 5xx da API). */
export function relatarErro(entrada: EntradaRelato): void {
  try {
    relatorPadrao().relatar(entrada);
  } catch {
    // nunca propaga
  }
}

/** Reconhece um `ErroApi` sem importar `api.ts` (evita ciclo de módulos). */
function comoErroApi(v: unknown): { status: number; code: string; requestId: string | null } | null {
  if (!(v instanceof Error)) return null;
  const x = v as Error & { status?: unknown; code?: unknown; requestId?: unknown };
  if (typeof x.status !== 'number' || typeof x.code !== 'string') return null;
  return { status: x.status, code: x.code, requestId: typeof x.requestId === 'string' ? x.requestId : null };
}

/** Liga `error`, `unhandledrejection` e o reenvio pendente (no carregamento e ao voltar a rede). */
export function instalarRelatoDeErros(): void {
  window.addEventListener('error', (ev) => {
    const erro: unknown = ev.error;
    relatarErro({
      origem: 'excecao',
      mensagem: erro instanceof Error ? erro.message : String(ev.message ?? 'erro desconhecido'),
      pilha: erro instanceof Error ? erro.stack : undefined,
    });
  });
  window.addEventListener('unhandledrejection', (ev) => {
    const motivo: unknown = ev.reason;
    const api = comoErroApi(motivo);
    if (api) {
      // Erro de API sem tratamento: só status e código (o `detail` pode ter dado do usuário; D-04, RNF-09).
      relatarErro({
        origem: 'api',
        mensagem: `API ${api.status} ${api.code}`,
        statusHttp: api.status,
        ...(api.requestId ? { requestId: api.requestId } : {}),
      });
      return;
    }
    relatarErro({
      origem: 'promessa',
      mensagem: motivo instanceof Error ? motivo.message : String(motivo),
      pilha: motivo instanceof Error ? motivo.stack : undefined,
    });
  });
  window.addEventListener('online', () => void relatorPadrao().reenviarPendentes());
  void relatorPadrao().reenviarPendentes();
}
