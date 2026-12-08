import { ErroDeNegocio, falha, ok, type Result } from '../../../shared-kernel';

export const SENHA_MIN = 10;
export const SENHA_MAX = 128;

export function validarSenha(s: string): Result<void> {
  if (s.length < SENHA_MIN) {
    return falha(
      new ErroDeNegocio('VALIDACAO', 'SENHA_FRACA', `A senha precisa ter ao menos ${SENHA_MIN} caracteres.`),
    );
  }
  if (s.length > SENHA_MAX) {
    return falha(
      new ErroDeNegocio('VALIDACAO', 'SENHA_FRACA', `A senha pode ter no máximo ${SENHA_MAX} caracteres.`),
    );
  }
  return ok(undefined);
}
