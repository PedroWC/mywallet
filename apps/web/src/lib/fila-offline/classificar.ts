import { CODIGOS } from '@extrato/shared';
import { ErroApi } from '../api';

/** O que fazer com um item da fila depois de uma tentativa de envio que falhou. */
export type Efeito =
  | { tipo: 'REMOVER' }
  | { tipo: 'REPETIR' }
  | { tipo: 'ATENCAO'; motivo: string; duplicidade: boolean }
  | { tipo: 'PAUSAR_SESSAO' };

export function classificar(erro: unknown): Efeito {
  if (!(erro instanceof ErroApi)) return { tipo: 'REPETIR' };
  if (erro.status === 0 || erro.status === 429 || erro.status >= 500) return { tipo: 'REPETIR' };
  if (erro.status === 401 && erro.code === CODIGOS.SESSAO_INVALIDA) return { tipo: 'PAUSAR_SESSAO' };
  if (erro.status >= 400 && erro.status < 500) {
    return {
      tipo: 'ATENCAO',
      motivo: erro.detail,
      duplicidade: erro.status === 409 && erro.code === CODIGOS.POSSIVEL_DUPLICIDADE,
    };
  }
  return { tipo: 'REPETIR' };
}
