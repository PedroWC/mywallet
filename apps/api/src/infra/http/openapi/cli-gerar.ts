import { dirname, resolve } from 'node:path';
import { montarAppDeDocumentacao } from './app-de-documentacao';
import { gerarOpenApi } from './gerar';

/** Caminho do contrato versionado, relativo à raiz do repositório. */
export const ARQUIVO_OPENAPI = resolve(dirname(import.meta.path), '../../../../../../docs/api/openapi.json');

export function textoDoContrato(): string {
  return `${JSON.stringify(gerarOpenApi(montarAppDeDocumentacao()), null, 2)}\n`;
}

if (import.meta.main) {
  const texto = textoDoContrato();
  if (process.argv.includes('--verificar')) {
    const atual = await Bun.file(ARQUIVO_OPENAPI)
      .text()
      .catch(() => '');
    if (atual !== texto) {
      console.error('docs/api/openapi.json está desatualizado. Rode: bun run openapi');
      process.exit(1);
    }
    console.log('docs/api/openapi.json está em dia.');
  } else {
    await Bun.write(ARQUIVO_OPENAPI, texto);
    console.log(`Contrato gravado em ${ARQUIVO_OPENAPI}`);
  }
}
