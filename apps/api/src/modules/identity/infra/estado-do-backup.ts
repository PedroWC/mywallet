import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/**
 * Lê o marcador que o `backup.sh` publica (segundos desde a época). Ausente, ilegível ou malformado vira `null`,
 * que o painel mostra como alerta: na dúvida, não há cópia.
 */
export async function lerUltimaCopiaExterna(diretorio: string | undefined): Promise<Date | null> {
  if (!diretorio) return null;
  let texto: string;
  try {
    texto = (await readFile(join(diretorio, 'ultimo_ok_externo'), 'utf8')).trim();
  } catch {
    return null;
  }
  return /^\d{1,11}$/.test(texto) ? new Date(Number(texto) * 1000) : null;
}
