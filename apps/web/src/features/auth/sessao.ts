import type { SessaoDto, UsuarioSessaoDto } from '@extrato/shared';
import type { Fetcher } from '../../lib/fetcher';

export type EstadoSessao =
  | { status: 'carregando' }
  | { status: 'anonimo' }
  | { status: 'autenticado'; usuario: UsuarioSessaoDto; accessToken: string };

export interface Sessao {
  obter(): EstadoSessao;
  assinar(fn: () => void): () => void;
  definir(s: SessaoDto): void;
  limpar(): void;
  renovar(): Promise<boolean>;
  sair(): Promise<void>;
}

/** Sessão só em memória (ADR-09): o access token nunca vai a storage nem a cookie legível. */
export function criarSessao(fetcher: Fetcher, base = '/api/v1', aoLimpar?: () => void): Sessao {
  let estado: EstadoSessao = { status: 'carregando' };
  const ouvintes = new Set<() => void>();
  let emVoo: Promise<boolean> | null = null;

  function mudar(novo: EstadoSessao) {
    estado = novo;
    for (const fn of [...ouvintes]) fn();
  }

  const sessao: Sessao = {
    obter: () => estado,
    assinar(fn) {
      ouvintes.add(fn);
      return () => ouvintes.delete(fn);
    },
    definir(s) {
      // Outro usuário na mesma aba: nada do anterior pode sobrar no cache.
      if (estado.status === 'autenticado' && estado.usuario.id !== s.usuario.id) aoLimpar?.();
      mudar({ status: 'autenticado', usuario: s.usuario, accessToken: s.accessToken });
    },
    limpar() {
      aoLimpar?.();
      mudar({ status: 'anonimo' });
    },
    renovar() {
      if (emVoo) return emVoo;
      emVoo = (async () => {
        await Promise.resolve(); // garante que `emVoo` já esteja atribuído antes de qualquer fetch
        try {
          const r = await fetcher(`${base}/auth/refresh`, {
            method: 'POST',
            credentials: 'same-origin',
          });
          if (!r.ok) {
            sessao.limpar();
            return false;
          }
          sessao.definir((await r.json()) as SessaoDto);
          return true;
        } catch {
          sessao.limpar();
          return false;
        } finally {
          emVoo = null;
        }
      })();
      return emVoo;
    },
    async sair() {
      try {
        await fetcher(`${base}/auth/logout`, { method: 'POST', credentials: 'same-origin' });
      } catch {
        // a sessão local é encerrada mesmo sem rede
      }
      sessao.limpar();
    },
  };
  return sessao;
}
