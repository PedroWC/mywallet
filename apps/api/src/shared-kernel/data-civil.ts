import { type ConvencaoCompetencia, competenciaDaData, ehDataCivil, ultimoDiaDoMes } from '@extrato/shared';

/** Data de calendário `YYYY-MM-DD`, sem fuso. A aritmética usa sempre UTC. */
export type DataCivil = string;

export type { ConvencaoCompetencia };
export { competenciaDaData, ehDataCivil, ultimoDiaDoMes };

const FORMATO = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_DIA = 86_400_000;

function paraUtc(d: DataCivil): number {
  const m = FORMATO.exec(d);
  return Date.UTC(Number(m?.[1]), Number(m?.[2]) - 1, Number(m?.[3]));
}

export function diasEntre(a: DataCivil, b: DataCivil): number {
  return Math.round((paraUtc(b) - paraUtc(a)) / MS_DIA);
}

export function adicionarDias(d: DataCivil, n: number): DataCivil {
  return new Date(paraUtc(d) + n * MS_DIA).toISOString().slice(0, 10);
}
