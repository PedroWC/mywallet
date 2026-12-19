const FORMATO = /^(\d{4})-(\d{2})-(\d{2})$/;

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

/**
 * Em que mês a fatura de cartão "mora" (RN-LAN-03):
 * - `FIM_CICLO`: no mês em que ela fecha. Fecha dia 10: compra até 10/12 é de dezembro, depois, de janeiro.
 * - `INICIO_CICLO`: no mês em que o ciclo começa. Fecha dia 2: de 03/12 a 02/01 é tudo de dezembro.
 */
export type ConvencaoCompetencia = 'FIM_CICLO' | 'INICIO_CICLO';

export const CONVENCOES_COMPETENCIA: readonly ConvencaoCompetencia[] = ['FIM_CICLO', 'INICIO_CICLO'];

function somarMes(ano: number, mes: number, n: number): [number, number] {
  const total = ano * 12 + (mes - 1) + n;
  return [Math.floor(total / 12), (total % 12) + 1];
}

const dois = (n: number): string => String(n).padStart(2, '0');

/**
 * RN-LAN-03: só vale para CREDITO com fechamento; os demais meios ficam no mês da data.
 * Fechamento maior que o último dia do mês vale o último dia.
 */
export function competenciaDaData(
  data: string,
  meio: { tipo: string; diaFechamento: number | null },
  convencao: ConvencaoCompetencia,
): string {
  const m = FORMATO.exec(data);
  const ano = Number(m?.[1]);
  const mes = Number(m?.[2]);
  const dia = Number(m?.[3]);
  let alvo: [number, number] = [ano, mes];
  if (meio.tipo === 'CREDITO' && meio.diaFechamento !== null) {
    const fechamento = Math.min(meio.diaFechamento, ultimoDiaDoMes(ano, mes));
    const jaFechou = dia > fechamento;
    if (convencao === 'FIM_CICLO') {
      if (jaFechou) alvo = somarMes(ano, mes, 1);
    } else if (!jaFechou) {
      // O ciclo desta data começou no dia seguinte ao fechamento do mês anterior: ainda no mês
      // anterior, salvo se aquele fechamento foi no último dia dele (aí começa no dia 1 deste mês).
      const [aa, am] = somarMes(ano, mes, -1);
      const ultimoAnterior = ultimoDiaDoMes(aa, am);
      if (Math.min(meio.diaFechamento, ultimoAnterior) < ultimoAnterior) alvo = [aa, am];
    }
  }
  return `${alvo[0]}-${dois(alvo[1])}`;
}

/** `'2027-01'` → `'01/2027'`. */
export function formatarCompetenciaCurta(competencia: string): string {
  const [ano, mes] = competencia.split('-');
  return `${mes}/${ano}`;
}
