/** SHA-256 em hexadecimal (64 caracteres), de texto (UTF-8) ou de bytes. */
export function sha256Hex(entrada: string | Uint8Array): string {
  return new Bun.CryptoHasher('sha256').update(entrada).digest('hex');
}
