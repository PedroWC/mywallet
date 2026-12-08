import { Competencia } from '../../../shared-kernel';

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
const ABA_MENSAL = new RegExp(`^(${MESES.join('|')})(\\d{2}|\\d{4})$`);

/** Nome de aba mensal ("Novembro26", "Março 2025") → competência; qualquer outra aba → null (RN-IMP-01). */
export function competenciaDaAba(nome: string): Competencia | null {
  const n = nome.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, '');
  const m = ABA_MENSAL.exec(n);
  if (!m?.[1] || !m[2]) return null;
  const ano = m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2]);
  const r = Competencia.parse(`${ano}-${String(MESES.indexOf(m[1]) + 1).padStart(2, '0')}`);
  return r.ok ? r.valor : null;
}
