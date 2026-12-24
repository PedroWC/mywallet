import { describe, expect, test } from 'bun:test';
import * as fc from 'fast-check';
import { redeDoIp } from './rede';

describe('redeDoIp', () => {
  test.each([
    ['203.0.113.9', '203.0.113.9'],
    ['::ffff:203.0.113.9', '203.0.113.9'],
    ['::FFFF:cb00:7109', '203.0.113.9'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2::/64'],
    ['2001:db8:1:2::9', '2001:db8:1:2::/64'],
    ['2001:DB8::1', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['::', '0:0:0:0::/64'],
    ['fe80::1%eth0', 'fe80::1%eth0'],
    ['lixo:x', 'lixo:x'],
    ['::1]/x@y', '::1]/x@y'],
    ['1:2:3', '1:2:3'],
  ])('IPv6 CA-01, CA-03, CA-06: %s → %s', (ip, chave) => {
    expect(redeDoIp(ip)).toBe(chave);
  });

  test('IPv6 CA-01: os 64 bits finais nunca mudam a chave', () => {
    const grupo = fc.integer({ min: 0, max: 0xffff }).map((n) => n.toString(16));
    const metade = fc.tuple(grupo, grupo, grupo, grupo).map((g) => g.join(':'));
    fc.assert(
      fc.property(metade, metade, metade, (rede, a, b) => {
        // `0:0:0:0:…` pode ser um IPv4 mapeado, que vale pelo IPv4.
        fc.pre(rede !== '0:0:0:0');
        expect(redeDoIp(`${rede}:${a}`)).toBe(redeDoIp(`${rede}:${b}`));
      }),
    );
  });
});
