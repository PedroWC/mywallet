/**
 * Q1 (T2-O1): cobertura de linhas de `domain/` e `application/` da API (RNF-25, mínimo de 80%).
 * Junta os relatórios lcov da suíte de unidade e da de integração (os casos de uso são exercitados
 * pela integração) e falha abaixo do limiar.
 *
 * Uso: `bun scripts/verificar-cobertura.ts [--limiar=80] unidade.lcov integracao.lcov ...`
 */
import { readFileSync } from 'node:fs';

/** `domain/` e `application/` da API, sem testes. */
const ALVO = /^apps\/api\/src\/(?:.*\/)?(?:domain|application)\/(?!.*\.test\.ts$).+\.ts$/;

export function juntarLcov(textos: string[]): Map<string, Map<number, number>> {
  const porArquivo = new Map<string, Map<number, number>>();
  for (const texto of textos) {
    let atual: Map<number, number> | undefined;
    for (const linha of texto.split('\n')) {
      if (linha.startsWith('SF:')) {
        const nome = linha.slice(3).trim();
        atual = porArquivo.get(nome) ?? new Map();
        porArquivo.set(nome, atual);
      } else if (linha.startsWith('DA:') && atual) {
        const [n, hits] = linha.slice(3).split(',').map(Number) as [number, number];
        atual.set(n, (atual.get(n) ?? 0) + hits);
      }
    }
  }
  return porArquivo;
}

if (import.meta.main) {
  const argumentos = process.argv.slice(2);
  const limiar = Number(argumentos.find((a) => a.startsWith('--limiar='))?.split('=')[1] ?? 80);
  const arquivos = argumentos.filter((a) => !a.startsWith('--'));
  if (arquivos.length === 0) {
    console.error('Informe ao menos um arquivo lcov.');
    process.exit(2);
  }

  const juntos = juntarLcov(arquivos.map((a) => readFileSync(a, 'utf8')));
  let total = 0;
  let cobertas = 0;
  const piores: { arquivo: string; pct: number; linhas: number }[] = [];
  for (const [arquivo, linhas] of juntos) {
    if (!ALVO.test(arquivo)) continue;
    const t = linhas.size;
    const c = [...linhas.values()].filter((h) => h > 0).length;
    total += t;
    cobertas += c;
    if (t > 0) piores.push({ arquivo, pct: (100 * c) / t, linhas: t });
  }
  const pct = total === 0 ? 0 : (100 * cobertas) / total;
  console.log(
    `Cobertura de linhas em domain/ e application/ da API: ${pct.toFixed(1)}% (${cobertas}/${total}), limiar ${limiar}%.`,
  );
  for (const p of piores.sort((a, b) => a.pct - b.pct).slice(0, 8)) {
    console.log(`  ${p.pct.toFixed(0).padStart(3)}%  ${p.arquivo} (${p.linhas} linhas)`);
  }
  if (total === 0 || pct < limiar) {
    console.error('Cobertura abaixo do limiar.');
    process.exit(1);
  }
}
