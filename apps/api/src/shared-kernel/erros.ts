export type TipoErro =
  | 'VALIDACAO'
  | 'NAO_AUTENTICADO'
  | 'PROIBIDO'
  | 'NAO_ENCONTRADO'
  | 'CONFLITO'
  | 'REGRA'
  | 'BLOQUEADO'
  | 'LIMITE';

export class ErroDeNegocio {
  constructor(
    readonly tipo: TipoErro,
    readonly code: string,
    readonly mensagem: string,
    readonly detalhes?: Readonly<Record<string, unknown>>,
  ) {}
}

/** Mesma resposta para recurso inexistente e de outro usuário (RN-ISO-03). */
export function naoEncontrado(): ErroDeNegocio {
  return new ErroDeNegocio('NAO_ENCONTRADO', 'RECURSO_NAO_ENCONTRADO', 'Recurso não encontrado.');
}
