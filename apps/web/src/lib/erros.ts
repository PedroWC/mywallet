import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ErroApi } from './api';
import { textos } from './textos';

/** "Código: <request_id>" só para falha do servidor (5xx): permite achar a linha do log (E-03). */
export function codigoDoErro(e: unknown): string | null {
  if (e instanceof ErroApi && e.status >= 500 && e.requestId) return textos.estado.codigo(e.requestId);
  return null;
}

/** Mensagem de tela para um erro: o `detail` da API (pt-BR) só em 4xx com código; senão, o genérico. */
export function mensagemDoErro(e: unknown): string {
  // Sem rede de fato (RF-LAN-13, CA-16): diz que a ação precisa de internet, em vez do erro genérico.
  if (
    e instanceof ErroApi &&
    e.status === 0 &&
    typeof navigator !== 'undefined' &&
    navigator.onLine === false
  ) {
    return textos.lancamento.offline.semConexaoAcao;
  }
  if (e instanceof ErroApi && e.status >= 400 && e.status < 500 && e.code !== 'ERRO_DESCONHECIDO') {
    return e.detail;
  }
  const codigo = codigoDoErro(e);
  return codigo ? `${textos.estado.erro} ${codigo}` : textos.estado.erro;
}

/** Liga `erros[]` do problem+json aos campos do formulário; devolve se algum foi ligado. */
export function aplicarErrosDosCampos<T extends FieldValues>(
  e: unknown,
  setError: UseFormSetError<T>,
  campos: readonly Path<T>[],
): boolean {
  if (!(e instanceof ErroApi)) return false;
  let aplicou = false;
  for (const item of e.erros) {
    const campo = campos.find((c) => c === item.campo);
    if (campo) {
      setError(campo, { type: 'server', message: item.mensagem });
      aplicou = true;
    }
  }
  return aplicou;
}
