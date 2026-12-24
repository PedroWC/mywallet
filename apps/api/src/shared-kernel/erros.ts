export type TipoErro =
  | 'VALIDACAO'
  | 'NAO_AUTENTICADO'
  | 'PROIBIDO'
  | 'NAO_ENCONTRADO'
  | 'CONFLITO'
  | 'REGRA'
  | 'BLOQUEADO'
  | 'LIMITE'
  | 'MUITO_GRANDE'
  | 'INDISPONIVEL';

export class ErroDeNegocio extends Error {
  override readonly name = 'ErroDeNegocio';

  constructor(
    readonly tipo: TipoErro,
    readonly code: string,
    readonly mensagem: string,
    readonly detalhes?: Readonly<Record<string, unknown>>,
  ) {
    super(mensagem);
  }
}

/** Mesma resposta para recurso inexistente e de outro usuário (RN-ISO-03). */
export function naoEncontrado(): ErroDeNegocio {
  return new ErroDeNegocio('NAO_ENCONTRADO', 'RECURSO_NAO_ENCONTRADO', 'Recurso não encontrado.');
}
