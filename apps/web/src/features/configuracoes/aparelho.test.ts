import { describe, expect, test } from 'bun:test';
import { descreverAparelho } from './aparelho';

describe('descreverAparelho (T2-O5 CA-K03)', () => {
  test.each([
    [
      'T2-O5 CA-K03: iPhone e Safari',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      'iPhone · Safari',
    ],
    [
      'T2-O5 CA-K03: Windows e Chrome',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      'Windows · Chrome',
    ],
    [
      'Windows e Edge (que também diz Chrome)',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0',
      'Windows · Edge',
    ],
    [
      'Android e Chrome',
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
      'Android · Chrome',
    ],
    [
      'Mac e Firefox',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:125.0) Gecko/20100101 Firefox/125.0',
      'Mac · Firefox',
    ],
    ['T2-O5 CA-K03: texto sem pista', 'curl/8.0', 'Aparelho desconhecido'],
    ['T2-O5 CA-K03: nulo', null, 'Aparelho desconhecido'],
    ['vazio', '', 'Aparelho desconhecido'],
  ])('%s', (_nome, ua, esperado) => {
    expect(descreverAparelho(ua)).toBe(esperado);
  });
});
