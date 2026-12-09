export type MotivoProblemaPlanilha =
  | 'DATA_INVALIDA'
  | 'VALOR_INVALIDO'
  | 'SEM_MAPEAMENTO'
  | 'NEGATIVO_AMBIGUO'
  | 'CATEGORIA_NAO_ENCONTRADA'
  | 'ESTABELECIMENTO_VAZIO'
  | 'PROPRIETARIO_VAZIO';

export interface PreviaPlanilhaDto {
  abas: { nome: string; competencia: string; linhas: number }[];
  proprietarios: { valor: string; linhas: number }[];
  contagem: {
    lidas: number;
    aImportar: number;
    jaImportadas: number;
    ignoradas: number;
    pendencias: number;
    ambiguas: number;
  };
  /** Até 200 problemas. */
  problemas: { aba: string; linha: number; motivo: MotivoProblemaPlanilha }[];
}

export interface ResultadoImportacaoDto {
  importacaoId: number;
  importados: number;
  jaImportados: number;
  ignorados: number;
  pendencias: number;
}
