import { dominioDoEmail } from './email-descartavel';

/**
 * Provedores abertos ao público: muita gente sem relação entre si usa o mesmo domínio, então eles têm um teto por
 * hora próprio, maior (RN-ABE-02). Os demais domínios seguem com o teto baixo.
 */
const PROVEDORES: ReadonlySet<string> = new Set([
  'aol.com',
  'bol.com.br',
  'fastmail.com',
  'globo.com',
  'globomail.com',
  'gmail.com',
  'gmx.com',
  'googlemail.com',
  'hotmail.com',
  'hotmail.com.br',
  'icloud.com',
  'ig.com.br',
  'live.com',
  'mac.com',
  'mail.com',
  'me.com',
  'msn.com',
  'oi.com.br',
  'outlook.com',
  'outlook.com.br',
  'pm.me',
  'proton.me',
  'protonmail.com',
  'r7.com',
  'terra.com.br',
  'uol.com.br',
  'yahoo.com',
  'yahoo.com.br',
  'yandex.com',
  'ymail.com',
  'zoho.com',
]);

export const ehProvedorPublico = (email: string): boolean => PROVEDORES.has(dominioDoEmail(email));

const GMAIL: ReadonlySet<string> = new Set(['gmail.com', 'googlemail.com']);

/**
 * A caixa que recebe a mensagem, só para a chave do limite (o e-mail gravado não muda): sem `+tag` e, no Gmail,
 * sem os pontos, que ele ignora.
 */
export function caixaDoEmail(email: string): string {
  const inteiro = email.slice(0, email.lastIndexOf('@')).toLowerCase();
  const dominio = dominioDoEmail(email);
  const local = inteiro.replace(/(?<=.)\+.*$/, '');
  return GMAIL.has(dominio) ? `${local.replaceAll('.', '')}@gmail.com` : `${local}@${dominio}`;
}
