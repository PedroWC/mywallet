import type { ErroDeNegocio } from './erros';

export type Result<T, E = ErroDeNegocio> =
  | { readonly ok: true; readonly valor: T }
  | { readonly ok: false; readonly erro: E };

export function ok<T>(valor: T): Result<T, never> {
  return { ok: true, valor };
}

export function falha<E>(erro: E): Result<never, E> {
  return { ok: false, erro };
}
