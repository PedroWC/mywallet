import { type DataCivil, ehDataCivil } from '../../../shared-kernel';
import type { ValorCelula } from './planilha';

const MESES = [
  'janeiro',
  'fevereiro',
  'marco',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];
const POR_EXTENSO = /^(?:[a-z]+(?:-feira)?\s*,?\s*)?(\d{1,2})\s+de\s+([a-z]+)\s+de\s+(\d{4})$/;
const BARRAS = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

const montar = (ano: string, mes: number, dia: string): DataCivil | null => {
  const d = `${ano}-${String(mes).padStart(2, '0')}-${dia.padStart(2, '0')}`;
  return ehDataCivil(d) ? d : null;
};

/** Célula de data da planilha → data civil; inválida → null (RN-IMP-05). */
export function parseDataPlanilha(v: ValorCelula): DataCivil | null {
  if (v !== null && typeof v === 'object') return ehDataCivil(v.data) ? v.data : null;
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
  const e = POR_EXTENSO.exec(t);
  if (e?.[1] && e[2] && e[3]) {
    const mes = MESES.indexOf(e[2]) + 1;
    return mes > 0 ? montar(e[3], mes, e[1]) : null;
  }
  const b = BARRAS.exec(t);
  if (b?.[1] && b[2] && b[3]) return montar(b[3], Number(b[2]), b[1]);
  return null;
}
