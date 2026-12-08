import { ErroDeNegocio, falha, ok, type Result } from '../../../shared-kernel';

export function validarNome(nome: string): Result<string> {
  const aparado = nome.trim();
  if (aparado.length < 1 || aparado.length > 80) {
    const mensagem = 'O nome precisa ter de 1 a 80 caracteres.';
    return falha(
      new ErroDeNegocio('VALIDACAO', 'NOME_INVALIDO', mensagem, { erros: [{ campo: 'nome', mensagem }] }),
    );
  }
  return ok(aparado);
}
