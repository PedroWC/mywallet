import { textos } from '../../lib/textos';

const SISTEMAS: Array<[RegExp, string]> = [
  [/iPhone/, 'iPhone'],
  [/iPad/, 'iPad'],
  [/Android/, 'Android'],
  [/Windows/, 'Windows'],
  [/Macintosh|Mac OS X/, 'Mac'],
  [/CrOS/, 'Chromebook'],
  [/Linux/, 'Linux'],
];

// A ordem importa: Edge e Opera também dizem "Chrome", e todo mundo diz "Safari".
const NAVEGADORES: Array<[RegExp, string]> = [
  [/Edg(?:e|A|iOS)?\//, 'Edge'],
  [/OPR\/|Opera/, 'Opera'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
];

const achar = (ua: string, tabela: Array<[RegExp, string]>) => tabela.find(([re]) => re.test(ua))?.[1];

/** "iPhone · Safari" a partir do `userAgent`; sem nada reconhecível, "Aparelho desconhecido". */
export function descreverAparelho(ua: string | null | undefined): string {
  if (!ua) return textos.sessoes.aparelhoDesconhecido;
  const partes = [achar(ua, SISTEMAS), achar(ua, NAVEGADORES)].filter(Boolean);
  return partes.length > 0 ? partes.join(' · ') : textos.sessoes.aparelhoDesconhecido;
}
