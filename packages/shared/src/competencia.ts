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
 * RN-LAN-03 (premissa Q-02): compra no dia do fechamento ou antes fica na competência
 * do mês; depois do fechamento, no mês seguinte. Só vale para CREDITO com fechamento.
 * Fechamento maior que o último dia do mês vale o último dia.
 */
export function competenciaDaData(
  data: string,
  meio: { tipo: string; diaFechamento: number | null },
): string {
  const m = FORMATO.exec(data);
  const ano = Number(m?.[1]);
  const mes = Number(m?.[2]);
  const dia = Number(m?.[3]);
  let a = ano;
  let mm = mes;
  if (meio.tipo === 'CREDITO' && meio.diaFechamento !== null) {
    const fechamento = Math.min(meio.diaFechamento, ultimoDiaDoMes(ano, mes));
    if (dia > fechamento) {
      mm += 1;
      if (mm > 12) {
        mm = 1;
        a += 1;
      }
    }
  }
  return `${a}-${String(mm).padStart(2, '0')}`;
}

/** `'2027-01'` → `'01/2027'`. */
export function formatarCompetenciaCurta(competencia: string): string {
  const [ano, mes] = competencia.split('-');
  return `${mes}/${ano}`;
}
