/** SHA-256 em hexadecimal (64 caracteres). */
export function sha256Hex(texto: string): string {
  return new Bun.CryptoHasher('sha256').update(texto).digest('hex');
}
