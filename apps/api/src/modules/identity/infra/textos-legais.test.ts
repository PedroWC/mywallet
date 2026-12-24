import { expect, test } from 'bun:test';
import { carregarTextosLegais, interpretar } from './textos-legais';

test('T2-O6 CA-T01: sem controlador ou contato não há termo vigente', () => {
  expect(carregarTextosLegais(undefined, 'x@y.z')).toBeNull();
  expect(carregarTextosLegais('Fulano', undefined)).toBeNull();
});

test('T2-O6 CA-T02: os textos têm versão e nenhum marcador sobra', () => {
  const t = carregarTextosLegais('Fulano de Tal', 'contato@exemplo.com');
  for (const legal of [t?.TERMOS, t?.PRIVACIDADE]) {
    // `.2`, `.3`… quando o texto muda mais de uma vez no mesmo dia.
    expect(legal?.versao).toMatch(/^\d{4}-\d{2}-\d{2}(\.\d+)?$/);
    expect(legal?.texto).toContain('Fulano de Tal');
    expect(legal?.texto).toContain('contato@exemplo.com');
    expect(legal?.texto).not.toContain('{{');
  }
  expect(() => interpretar('sem versão', 'a', 'b')).toThrow();
});
