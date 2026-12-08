import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ErroApi } from './api';
import { textos } from './textos';

/** Mensagem de tela para um erro: o `detail` da API (pt-BR) só em 4xx com código; senão, o genérico. */
export function mensagemDoErro(e: unknown): string {
  if (e instanceof ErroApi && e.status >= 400 && e.status < 500 && e.code !== 'ERRO_DESCONHECIDO') {
    return e.detail;
  }
  return textos.estado.erro;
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
