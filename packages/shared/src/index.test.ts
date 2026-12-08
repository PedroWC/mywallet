import { expect, test } from 'bun:test';
import { VERSAO_CONTRATO } from './index';

test('versão do contrato é 1', () => {
  expect(VERSAO_CONTRATO).toBe(1);
});
