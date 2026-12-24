import type { SessaoDto, UsuarioSessaoDto } from '@extrato/shared';
import { descartarCorpo, type Fetcher } from '../../lib/fetcher';

export type EstadoSessao =
  | { status: 'carregando' }
  /** `motivo`: por que a sessão acabou, para a tela de entrada avisar uma vez (`descartarMotivo`). */
  | { status: 'anonimo'; motivo?: 'conta-excluida' }
  /** Bootstrap sem resposta conclusiva do refresh (rede, 429, 5xx): recuperável com nova tentativa. */
  | { status: 'erro' }
  | { status: 'autenticado'; usuario: UsuarioSessaoDto; accessToken: string };

/**
 * `invalida`: o servidor recusou (401) e a sessão foi limpa. `indeterminada`: sem resposta
 * conclusiva (rede, 429, 5xx); a sessão em memória é mantida.
 */
export type ResultadoRenovacao = 'renovada' | 'invalida' | 'indeterminada';

export interface Sessao {
  obter(): EstadoSessao;
  assinar(fn: () => void): () => void;
  definir(s: SessaoDto): void;
  limpar(opcoes?: { motivo: 'conta-excluida' }): void;
  /** A tela de entrada já mostrou o aviso do `motivo`: tira-o, para não reaparecer entre telas anônimas. */
  descartarMotivo(): void;
  renovar(): Promise<ResultadoRenovacao>;
  sair(): Promise<void>;
}

/** Sessão só em memória (ADR-09): o access token nunca vai a storage nem a cookie legível. */
export function criarSessao(fetcher: Fetcher, base = '/api/v1', aoLimpar?: () => void): Sessao {
  let estado: EstadoSessao = { status: 'carregando' };
  const ouvintes = new Set<() => void>();
  let emVoo: Promise<ResultadoRenovacao> | null = null;

  function mudar(novo: EstadoSessao) {
    estado = novo;
    for (const fn of [...ouvintes]) fn();
  }

  /** Sem veredito do servidor: só o bootstrap sai de `carregando` (para o erro recuperável). */
  function indeterminada(): ResultadoRenovacao {
    if (estado.status === 'carregando') mudar({ status: 'erro' });
    return 'indeterminada';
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
    limpar(opcoes) {
      // Sem sessão não há dado de ninguém no cache, e limpá-lo prenderia a consulta em curso da página pública.
      if (estado.status === 'autenticado') aoLimpar?.();
      mudar(opcoes?.motivo ? { status: 'anonimo', motivo: opcoes.motivo } : { status: 'anonimo' });
    },
    descartarMotivo() {
      if (estado.status === 'anonimo' && estado.motivo) mudar({ status: 'anonimo' });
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
          if (r.status === 401) {
            await descartarCorpo(r);
            sessao.limpar();
            return 'invalida';
          }
          if (!r.ok) {
            await descartarCorpo(r);
            return indeterminada();
          }
          sessao.definir((await r.json()) as SessaoDto);
          return 'renovada';
        } catch {
          return indeterminada();
        } finally {
          emVoo = null;
        }
      })();
      return emVoo;
    },
    async sair() {
      try {
        await descartarCorpo(
          await fetcher(`${base}/auth/logout`, { method: 'POST', credentials: 'same-origin' }),
        );
      } catch {
        // a sessão local é encerrada mesmo sem rede
      }
      sessao.limpar();
    },
  };
  return sessao;
}
