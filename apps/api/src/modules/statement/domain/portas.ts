import type { Result } from '../../../shared-kernel';

/** Extrai o texto de um PDF em memória: linhas visuais separadas por `\n`, páginas na ordem (D-06, RN-FAT-18). */
export interface ExtratorTextoPdf {
  extrair(bytes: Uint8Array, senha?: string): Promise<Result<string>>;
}
