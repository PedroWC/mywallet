import type { DataCivil } from '../data-civil';
import { ErroDeNegocio } from '../erros';
import { falha, ok, type Result } from '../result';
import type { Competencia } from './competencia';

/** Dia de vencimento/recorrência (1..31). */
export class DiaDoMes {
  private constructor(readonly valor: number) {
    Object.freeze(this);
  }

  static de(n: number): Result<DiaDoMes> {
    if (!Number.isInteger(n) || n < 1 || n > 31) {
      return falha(
        new ErroDeNegocio('VALIDACAO', 'DIA_DO_MES_INVALIDO', 'Dia do mês deve ser um inteiro entre 1 e 31.'),
      );
    }
    return ok(new DiaDoMes(n));
  }

  /** Limita ao último dia do mês (RN-REC-02). */
  naCompetencia(c: Competencia): DataCivil {
    const dia = Math.min(this.valor, c.diasNoMes());
    return `${c.toString()}-${String(dia).padStart(2, '0')}`;
  }
}
