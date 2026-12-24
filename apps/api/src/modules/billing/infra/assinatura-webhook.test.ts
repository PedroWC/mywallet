import { describe, expect, test } from 'bun:test';
import { createHmac } from 'node:crypto';
import { assinaturaValida, ID_DO_RECURSO } from './assinatura-webhook';

const segredo = 'x'.repeat(40);
const assinar = (id: string, req: string, ts = '1742505638683') =>
  `ts=${ts},v1=${createHmac('sha256', segredo).update(`id:${id};request-id:${req};ts:${ts};`).digest('hex')}`;

describe('T2-O7 CA-W01: assinatura do webhook', () => {
  test('T2-O7 CA-W01: aceita a assinatura certa, com id em maiúsculas normalizado', () => {
    expect(
      assinaturaValida({ segredo, assinatura: assinar('123', 'r1'), requisicaoId: 'r1', recursoId: '123' }),
    ).toBe(true);
    expect(
      assinaturaValida({ segredo, assinatura: assinar('ab1', 'r1'), requisicaoId: 'r1', recursoId: 'AB1' }),
    ).toBe(true);
  });

  test('T2-O7 CA-W01: recusa outro id, outra requisição, outro segredo e cabeçalho ausente ou torto', () => {
    const certa = { segredo, assinatura: assinar('123', 'r1'), requisicaoId: 'r1', recursoId: '123' };
    for (const errada of [
      { recursoId: '124' },
      { requisicaoId: 'r2' },
      { segredo: 'y'.repeat(40) },
      { assinatura: undefined },
      { requisicaoId: undefined },
      { assinatura: 'v1=abc' },
      { assinatura: `ts=1,v1=${'z'.repeat(64)}` },
      { assinatura: '' },
    ]) {
      expect(assinaturaValida({ ...certa, ...errada })).toBe(false);
    }
  });

  test('T2-O7 CA-W09: id com barra, ponto ou espaço não passa', () => {
    for (const ruim of ['1/2', '../1', '1 2', '', 'a'.repeat(65)])
      expect(ID_DO_RECURSO.test(ruim)).toBe(false);
    expect(ID_DO_RECURSO.test('2c938084726fca480172750000000000')).toBe(true);
  });
});
