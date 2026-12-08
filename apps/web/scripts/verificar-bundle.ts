// RNF-14: bundle inicial (JS referenciado por dist/index.html) <= 200 KB gzip.
import { gzipSync } from 'node:zlib';

const LIMITE_KB = 200;
const dist = new URL('../dist/', import.meta.url);
const html = await Bun.file(new URL('index.html', dist)).text();
const arquivos = [...html.matchAll(/(?:src|href)="\/?(assets\/[^"]+\.js)"/g)].map((m) => m[1] as string);

if (arquivos.length === 0) {
  console.error('Nenhum .js referenciado em dist/index.html. Rode o build antes.');
  process.exit(1);
}

let total = 0;
for (const a of arquivos) {
  const tamanho = gzipSync(await Bun.file(new URL(a, dist)).arrayBuffer()).length;
  total += tamanho;
  console.log(`${a}: ${(tamanho / 1024).toFixed(1)} KB gzip`);
}
const totalKb = total / 1024;
console.log(`Total: ${totalKb.toFixed(1)} KB gzip (limite ${LIMITE_KB} KB)`);
if (totalKb > LIMITE_KB) {
  console.error('Bundle acima do limite (RNF-14).');
  process.exit(1);
}
