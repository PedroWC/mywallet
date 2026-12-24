const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

export { formatarBRL } from '@extrato/shared';

/** `'2026-12-07'` → `'07/12/2026'`. */
export function formatarData(data: string): string {
  const [ano, mes, dia] = data.split('-');
  return `${dia}/${mes}/${ano}`;
}

/** `'2026-12'` → `'Dezembro 2026'`. */
export function formatarCompetencia(competencia: string): string {
  const [ano, mes] = competencia.split('-');
  return `${MESES[Number(mes) - 1]} ${ano}`;
}

/** Segundos → `mm:ss` (ex.: 900 → `15:00`). */
export function formatarMmSs(segundos: number): string {
  const total = Math.max(0, Math.floor(segundos));
  const mm = Math.floor(total / 60)
    .toString()
    .padStart(2, '0');
  const ss = (total % 60).toString().padStart(2, '0');
  return `${mm}:${ss}`;
}

/** ISO UTC → `dd/MM/yyyy HH:mm` no fuso informado. */
/** Data de hoje (AAAA-MM-DD) no fuso de negócio; usada quando o servidor não pode informar `hoje` (offline). */
export function hojeNoFuso(agora: Date = new Date(), fuso = 'America/Campo_Grande'): string {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(agora);
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return `${v('year')}-${v('month')}-${v('day')}`;
}

export function formatarDataHora(iso: string, fuso = 'America/Campo_Grande'): string {
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: fuso,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(iso));
  const p = (t: string) => partes.find((x) => x.type === t)?.value ?? '';
  return `${p('day')}/${p('month')}/${p('year')} ${p('hour')}:${p('minute')}`;
}

/** ISO UTC → `dd/MM/yyyy` no fuso de negócio. */
export const formatarDiaDoInstante = (iso: string): string => formatarData(hojeNoFuso(new Date(iso)));

/** `'2026-12'` ou `'2026-12-01'` → `'dezembro de 2026'`. */
export function formatarCompetenciaPorExtenso(competencia: string): string {
  const [ano, mes] = competencia.split('-');
  return `${MESES[Number(mes) - 1]?.toLowerCase()} de ${ano}`;
}

/** `'2026-12'` → `'dezembro'`. */
export function nomeDoMes(competencia: string): string {
  const [, mes] = competencia.split('-');
  return MESES[Number(mes) - 1]?.toLowerCase() ?? '';
}
