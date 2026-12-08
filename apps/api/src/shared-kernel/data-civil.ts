/** Data de calendário `YYYY-MM-DD`, sem fuso. A aritmética usa sempre UTC. */
export type DataCivil = string;

const FORMATO = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_DIA = 86_400_000;

function paraUtc(d: DataCivil): number {
  const m = FORMATO.exec(d);
  return Date.UTC(Number(m?.[1]), Number(m?.[2]) - 1, Number(m?.[3]));
}

export function ultimoDiaDoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

export function ehDataCivil(s: string): boolean {
  const m = FORMATO.exec(s);
  if (!m) return false;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= ultimoDiaDoMes(ano, mes);
}

export function diasEntre(a: DataCivil, b: DataCivil): number {
  return Math.round((paraUtc(b) - paraUtc(a)) / MS_DIA);
}

export function adicionarDias(d: DataCivil, n: number): DataCivil {
  return new Date(paraUtc(d) + n * MS_DIA).toISOString().slice(0, 10);
}
