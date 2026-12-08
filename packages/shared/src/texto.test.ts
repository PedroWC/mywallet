import { describe, expect, test } from 'bun:test';
import { normalizarEstabelecimento } from './texto';

describe('normalizarEstabelecimento', () => {
  test('RN-LAN-11: normaliza', () => {
    expect(normalizarEstabelecimento('  COMPER  Itanhangá!! ')).toBe('comper itanhanga');
    expect(normalizarEstabelecimento('Cömper')).toBe('comper');
    expect(normalizarEstabelecimento('Pão-de-Açúcar')).toBe('pao de acucar');
    expect(normalizarEstabelecimento("McDonald's / Shopping")).toBe('mcdonald s shopping');
    expect(normalizarEstabelecimento('x'.repeat(250)).length).toBe(200);
  });
  test('RN-LAN-11: pontuação vira espaço, então grafias com hífen e espaço se igualam', () => {
    expect(normalizarEstabelecimento('Pão-de-Açúcar')).toBe(normalizarEstabelecimento('Pão de Açúcar'));
    expect(normalizarEstabelecimento('Posto.Shell')).toBe(normalizarEstabelecimento('Posto Shell'));
  });
});
