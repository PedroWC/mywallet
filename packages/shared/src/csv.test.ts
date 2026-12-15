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
  test('neutraliza fórmulas que começam com tabulação ou retorno de carro', () => {
    expect(paraCsv([['\tcmd', 'x']])).toBe("'\tcmd;x\r\n");
    expect(paraCsv([['\r=1+1']])).toBe('"\'\r=1+1"\r\n');
  });
  test('RNF-19: centavos que não são inteiros seguros lançam, sem o valor na mensagem', () => {
    for (const v of [1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53]) {
      expect(() => paraCsv([[v]])).toThrow(RangeError);
      expect(() => paraCsv([[v]])).toThrow('Centavos deve ser inteiro seguro.');
    }
  });
  test('BOM UTF-8', () => {
    expect(BOM_UTF8).toBe('﻿');
  });
});
