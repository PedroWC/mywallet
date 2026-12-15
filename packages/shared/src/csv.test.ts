import { describe, expect, test } from 'bun:test';
import { BOM_UTF8, paraCsv } from './csv';

describe('paraCsv (RF-EXP: exportação CSV)', () => {
  test('separador ;, CRLF, centavos em vírgula, aspas e null', () => {
    const saida = paraCsv([
      ['Data', 'Valor'],
      ['2026-12-01', 4590],
      ['=HYPERLINK("x")', -1234],
      ['a;b', null],
      ['diz "oi"\nfim', 0],
    ]);
    expect(saida).toBe(
      [
        'Data;Valor',
        '2026-12-01;45,90',
        '"\'=HYPERLINK(""x"")";-12,34',
        '"a;b";',
        '"diz ""oi""\nfim";0,00',
        '',
      ].join('\r\n'),
    );
  });
  test('neutraliza fórmulas em texto', () => {
    expect(paraCsv([['+1', '@soma', '-2']]).trim()).toBe("'+1;'@soma;'-2");
  });
  test('texto comum inalterado e número negativo sem apóstrofo', () => {
    expect(paraCsv([['Açaí', -1234]]).trim()).toBe('Açaí;-12,34');
  });
  test('BOM UTF-8', () => {
    expect(BOM_UTF8).toBe('﻿');
  });
});
