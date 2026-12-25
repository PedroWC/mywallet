import { describe, expect, test } from 'bun:test';
import { ATRASO_MAXIMO_S, atrasoAposFalhas, chaveDeLogin } from './atraso-de-login';

describe('atrasoAposFalhas (RN-USR-14)', () => {
  test('T2-O1 CA-07: sem atraso até a 3ª falha; depois dobra a partir de 1 s', () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(atrasoAposFalhas)).toEqual([0, 0, 0, 1, 2, 4, 8]);
  });
  test('T2-O1 CA-07: o atraso para no teto de 15 min', () => {
    expect(atrasoAposFalhas(13)).toBe(512);
    expect(atrasoAposFalhas(14)).toBe(ATRASO_MAXIMO_S);
    expect(atrasoAposFalhas(500)).toBe(ATRASO_MAXIMO_S);
  });
});

describe('chaveDeLogin', () => {
  test('e-mail normalizado e IP compõem a chave', () => {
    expect(chaveDeLogin('  Ana@Teste.DEV ', '10.0.0.1')).toBe('ana@teste.dev|10.0.0.1');
    expect(chaveDeLogin('ana@teste.dev', null)).toBe('ana@teste.dev|sem-ip');
  });
  test('IPv6 CA-04: endereços do mesmo /64 são o mesmo par', () => {
    const par = chaveDeLogin('ana@teste.dev', '2001:db8:1:2::9');
    expect(chaveDeLogin('ana@teste.dev', '2001:db8:1:2::a')).toBe(par);
    expect(chaveDeLogin('ana@teste.dev', '2001:db8:1:3::9')).not.toBe(par);
  });
});
