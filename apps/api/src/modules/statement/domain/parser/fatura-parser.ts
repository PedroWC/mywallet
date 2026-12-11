import type { Competencia } from '../../../../shared-kernel';
import type { FaturaExtraida } from '../fatura';

/** Contrato de docs/06 §6; `contexto` permite inferir o ano de datas `dd/mm`. */
export interface FaturaParser {
  readonly emissor: string;
  suporta(texto: string): boolean;
  extrair(texto: string, contexto: { competencia: Competencia }): FaturaExtraida;
}
