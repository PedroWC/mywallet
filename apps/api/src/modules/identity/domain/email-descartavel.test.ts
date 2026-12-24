import { expect, test } from 'bun:test';
import { ehEmailDescartavel } from './email-descartavel';

test('T2-O6 CA-A02: reconhece domínio descartável, subdomínio e caixa; domínio comum passa', () => {
  expect(ehEmailDescartavel('a@mailinator.com')).toBe(true);
  expect(ehEmailDescartavel('a@Caixa.MAILINATOR.com')).toBe(true);
  expect(ehEmailDescartavel('a@gmail.com')).toBe(false);
  expect(ehEmailDescartavel('a@naomailinator.com')).toBe(false);
});
