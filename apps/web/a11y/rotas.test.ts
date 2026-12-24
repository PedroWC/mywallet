import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROTAS_AUDITADAS } from './rotas';

/** Os caminhos declarados em `rotas.tsx`, inclusive os dois grupos montados com `map`. */
function rotasDoApp(): string[] {
  const fonte = readFileSync(join(import.meta.dir, '../src/app/rotas.tsx'), 'utf8');
  const fixas = [...fonte.matchAll(/\bpath="([^"]+)"/g)].map((m) => m[1] as string);
  const configuracoes = [...fonte.matchAll(/\{ caminho: '([^']+)'/g)].map(
    (m) => `mais/configuracoes/${m[1]}`,
  );
  expect([...fonte.matchAll(/\bpath=\{/g)], 'novo grupo de rotas com map: ensine este teste').toHaveLength(2);
  return [...fixas, 'termos', 'privacidade', ...configuracoes].filter((r) => r !== '*');
}

describe('varredura de acessibilidade', () => {
  test('Auditoria CA-02: toda rota do app está na varredura, e só elas', () => {
    expect(ROTAS_AUDITADAS.map((r) => r.caminho).sort()).toEqual(rotasDoApp().sort());
  });
});
