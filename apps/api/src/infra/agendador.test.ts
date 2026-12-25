import { describe, expect, test } from 'bun:test';
import { agendar, umDeCadaVez } from './agendador';

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('agendador comum das rotinas', () => {
  test('falha vira aviso com o nome da rotina, sem a mensagem do erro, e parar() cancela', async () => {
    const avisos: [string, Record<string, unknown>][] = [];
    let rodadas = 0;
    const a = agendar(
      [
        {
          nome: 'exemplo',
          aCadaMs: 5,
          atrasoMs: 1,
          rodar: async () => {
            rodadas++;
            throw new TypeError('segredo@x.com');
          },
        },
      ],
      (m, extra) => void avisos.push([m, extra]),
    );
    await espera(40);
    a.parar();
    const n = rodadas;
    expect(n).toBeGreaterThan(1);
    expect(avisos[0]).toEqual(['falha na rotina agendada', { rotina: 'exemplo', erro: 'TypeError' }]);
    await espera(25);
    expect(rodadas).toBe(n);
  });

  test('umDeCadaVez: chamadas durante a execução viram uma só, ao fim dela', async () => {
    let simultaneas = 0;
    let maximo = 0;
    let vezes = 0;
    const rodar = umDeCadaVez(async () => {
      vezes++;
      maximo = Math.max(maximo, ++simultaneas);
      await espera(5);
      simultaneas--;
    });
    await Promise.all([rodar(), rodar(), rodar()]);
    expect({ vezes, maximo }).toEqual({ vezes: 2, maximo: 1 });
  });
});
