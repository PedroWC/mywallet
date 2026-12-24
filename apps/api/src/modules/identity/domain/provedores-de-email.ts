import { dominioDoEmail } from './email-descartavel';

/**
 * Provedores abertos ao público: muita gente sem relação entre si usa o mesmo domínio, então eles têm um teto por
 * hora próprio, maior (RN-CAD-02). Os demais domínios seguem com o teto baixo.
 */
const PROVEDORES: ReadonlySet<string> = new Set([
  'aol.com',
  'bol.com.br',
  'gmail.com',
  'gmx.com',
  'googlemail.com',
  'hotmail.com',
  'hotmail.com.br',
  'icloud.com',
  'ig.com.br',
  'live.com',
  'mac.com',
  'me.com',
  'msn.com',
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
  'ymail.com',
  'zoho.com',
]);

export const ehProvedorPublico = (email: string): boolean => PROVEDORES.has(dominioDoEmail(email));
