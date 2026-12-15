import { type Centavos, type DataCivil, falha, ok, type Result } from '../../../shared-kernel';
import { dataInvalida, valorInvalido } from './erros';

export type SentidoAcerto = 'RECEBIDO' | 'PAGO';

/** Acerto com um responsável não titular; não é lançamento e não entra nos totais de consumo (RN-ARE-05). */
export interface Acerto {
  id: number;
  responsavelId: number;
  data: DataCivil;
  valor: Centavos;
  sentido: SentidoAcerto;
  observacao: string | null;
}

export type DadosAcerto = Omit<Acerto, 'id'>;

/** UC-13 E1 (valor > 0) e RN-ARE-05 (data não futura, no fuso do usuário). */
export function validarAcerto(e: { valor: Centavos; data: DataCivil }, hoje: DataCivil): Result<void> {
  if (!Number.isSafeInteger(e.valor) || e.valor <= 0) return falha(valorInvalido());
  if (e.data > hoje) return falha(dataInvalida());
  return ok(undefined);
}
