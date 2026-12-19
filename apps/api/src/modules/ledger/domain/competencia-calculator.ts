import { Competencia, competenciaDaData, type DataCivil } from '../../../shared-kernel';
import type { MeioParaCompetencia } from './lancamento';

// biome-ignore lint/complexity/noStaticOnlyClass: contrato de docs/06 §6 (Factory)
export class CompetenciaCalculator {
  /** RN-LAN-03. */
  static calcular(data: DataCivil, meio: MeioParaCompetencia): Competencia {
    const r = Competencia.parse(competenciaDaData(data, meio, meio.convencao));
    if (!r.ok) throw new RangeError(`Competência calculada inválida para ${data}`);
    return r.valor;
  }

  /** Competência imposta (fixos, parcelas, importação): manual só se difere da calculada. */
  static forcada(
    data: DataCivil,
    meio: MeioParaCompetencia,
    alvo: Competencia,
  ): { competencia: Competencia; competenciaManual: boolean } {
    return { competencia: alvo, competenciaManual: !CompetenciaCalculator.calcular(data, meio).equals(alvo) };
  }
}
