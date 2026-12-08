import { ErroDeNegocio } from '../erros';
import { falha, ok, type Result } from '../result';

const FORMATO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TAMANHO_MAX = 254;

export class EmailAddress {
  private constructor(readonly valor: string) {
    Object.freeze(this);
  }

  static criar(texto: string): Result<EmailAddress> {
    const v = texto.trim().toLowerCase();
    if (v.length > TAMANHO_MAX || !FORMATO.test(v)) {
      return falha(new ErroDeNegocio('VALIDACAO', 'EMAIL_INVALIDO', 'E-mail inválido.'));
    }
    return ok(new EmailAddress(v));
  }
}
