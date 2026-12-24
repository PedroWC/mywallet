import { describe, expect, test } from 'bun:test';
import * as fc from 'fast-check';
import { adicionarDias } from '../../../shared-kernel';
import { dataDaFatura, datasEntre, dentroDoHorario, naJanela } from './vencimentos';

describe('RN-LEM-02/03/05: datas e janela de aviso', () => {
  test('LEM CA-02: avisa a partir de 3 dias antes', () => {
    expect(naJanela('2027-01-10', '2027-01-07')).toBe(true);
    expect(naJanela('2027-01-10', '2027-01-06')).toBe(false);
  });

  test('LEM CA-09: vale até o próprio dia do vencimento; vencido, não', () => {
    expect(naJanela('2027-01-10', '2027-01-10')).toBe(true);
    expect(naJanela('2027-01-10', '2027-01-11')).toBe(false);
  });

  test('LEM CA-03: dia que o mês não tem vale o último dia, inclusive na virada do ano', () => {
    expect(datasEntre(31, '2027-02-26', '2027-03-01')).toEqual(['2027-02-28']);
    expect(datasEntre(29, '2028-02-26', '2028-03-01')).toEqual(['2028-02-29']);
    expect(datasEntre(31, '2027-04-27', '2027-04-30')).toEqual(['2027-04-30']);
    expect(datasEntre(1, '2026-12-29', '2027-01-01')).toEqual(['2027-01-01']);
    expect(datasEntre(31, '2026-12-31', '2027-01-03')).toEqual(['2026-12-31']);
    expect(datasEntre(5, '2027-01-06', '2027-01-09')).toEqual([]);
    expect(datasEntre(10, '2026-12-05', '2027-01-20')).toEqual(['2026-12-10', '2027-01-10']);
  });

  test('LEM CA-03: em 2 anos, dia a dia, cada vencimento aparece uma vez por mês civil', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 31 }), (dia) => {
        const vistos = new Set<string>();
        for (let hoje = '2027-01-01'; hoje <= '2028-12-31'; hoje = adicionarDias(hoje, 1)) {
          const doDia = datasEntre(dia, hoje, adicionarDias(hoje, 3));
          expect(new Set(doDia).size).toBe(doDia.length);
          for (const d of doDia) if (d <= '2028-12-31') vistos.add(d);
        }
        expect([...vistos].map((d) => d.slice(0, 7)).sort()).toEqual(
          Array.from(
            { length: 24 },
            (_, i) => `${2027 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`,
          ),
        );
      }),
      { numRuns: 31 },
    );
  });

  test('LEM CA-04: vale a data do PDF a até 10 dias da calculada, a mais próxima', () => {
    expect(dataDaFatura('2027-01-10', ['2027-01-12'])).toBe('2027-01-12');
    expect(dataDaFatura('2027-01-10', ['2027-01-07'])).toBe('2027-01-07');
    expect(dataDaFatura('2027-01-10', ['2026-12-12'])).toBe('2027-01-10');
    expect(dataDaFatura('2027-01-10', ['2026-12-31'])).toBe('2026-12-31');
    expect(dataDaFatura('2027-01-10', ['2026-12-30'])).toBe('2027-01-10');
    expect(dataDaFatura('2027-01-10', ['2027-01-18', '2027-01-09'])).toBe('2027-01-09');
    expect(dataDaFatura('2027-01-10', [])).toBe('2027-01-10');
  });

  test('LEM CA-02: só das 8h às 20h no fuso da pessoa', () => {
    // Campo Grande = UTC-4; Noronha = UTC-2.
    const em = (hora: string, fuso: string) => dentroDoHorario(new Date(`2027-01-07T${hora}Z`), fuso);
    const cg = 'America/Campo_Grande';
    const noronha = 'America/Noronha';
    expect([em('11:59:59', cg), em('12:00:00', cg), em('23:59:59', cg)]).toEqual([false, true, true]);
    expect(dentroDoHorario(new Date('2027-01-08T00:00:00Z'), cg)).toBe(false);
    expect(dentroDoHorario(new Date('2027-01-08T04:00:00Z'), cg)).toBe(false);
    expect([em('09:59:59', noronha), em('10:00:00', noronha)]).toEqual([false, true]);
    expect([em('21:59:59', noronha), em('22:00:00', noronha)]).toEqual([true, false]);
  });
});
