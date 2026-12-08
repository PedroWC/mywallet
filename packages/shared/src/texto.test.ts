import { describe, expect, test } from 'bun:test';
import { normalizarEstabelecimento } from './texto';

describe('normalizarEstabelecimento', () => {
  test('RN-LAN-11: normaliza', () => {
    expect(normalizarEstabelecimento('  COMPER  Itanhangá!! ')).toBe('comper itanhanga');
    expect(normalizarEstabelecimento('Cömper')).toBe('comper');
    expect(normalizarEstabelecimento('Pão-de-Açúcar')).toBe('paodeacucar');
    expect(normalizarEstabelecimento('x'.repeat(250)).length).toBe(200);
  });
});
