import { describe, expect, test } from 'bun:test';
import type { RecorrenciaDto } from '@extrato/shared';
import * as fc from 'fast-check';
import { ordenarPorDia, resumirFixos } from './resumo';

function fixo(extra: Partial<RecorrenciaDto>): RecorrenciaDto {
  return {
    id: 1,
    descricao: 'X',
    estabelecimento: 'X',
    tipo: 'DESPESA',
    valorPadrao: 100,
    valorVariavel: false,
    diaMes: 10,
    meioPagamento: null,
    responsavel: { id: 1, nome: 'Eu' },
    categoria: null,
    ativa: true,
    inicioCompetencia: '2026-12',
    fimCompetencia: null,
    situacao: 'ATIVA',
    ...extra,
  };
}

describe('resumo dos fixos (T2-O5 UX-04)', () => {
  test('T2-O5 CA-F01: saem e entram somam exatamente em centavos (propriedade)', () => {
    const arbitrario = fc.array(
      fc.record({
        tipo: fc.constantFrom('DESPESA', 'RECEITA', 'APORTE_RESERVA' as const),
        valorPadrao: fc.integer({ min: 1, max: 5_000_000 }),
        situacao: fc.constantFrom('ATIVA', 'PAUSADA', 'ENCERRADA' as const),
      }),
      { maxLength: 40 },
    );
    fc.assert(
      fc.property(arbitrario, (itens) => {
        const dtos = itens.map((i, n) => fixo({ id: n, ...i }));
        const r = resumirFixos(dtos);
        const esperado = (tipo: string) =>
          itens
            .filter((i) => i.situacao === 'ATIVA' && i.tipo === tipo)
            .reduce((s, i) => s + i.valorPadrao, 0);
        expect(r.saem).toBe(esperado('DESPESA'));
        expect(r.entram).toBe(esperado('RECEITA'));
        expect(Number.isInteger(r.saem) && Number.isInteger(r.entram)).toBe(true);
      }),
    );
  });

  test('T2-O5 CA-F01: fixo ativo sem valor de referência fica fora e é contado', () => {
    const r = resumirFixos([fixo({ valorPadrao: 0 }), fixo({ id: 2, valorPadrao: 1050 })]);
    expect(r).toEqual({ saem: 1050, entram: 0, semReferencia: 1 });
  });

  test('T2-O5 CA-F02: ordem pelo dia, com pausado e encerrado por último', () => {
    const ordem = ordenarPorDia([
      fixo({ id: 1, descricao: 'C', diaMes: 20 }),
      fixo({ id: 2, descricao: 'P', diaMes: 1, situacao: 'PAUSADA' }),
      fixo({ id: 3, descricao: 'A', diaMes: 5 }),
      fixo({ id: 4, descricao: 'E', diaMes: 2, situacao: 'ENCERRADA' }),
    ]).map((f) => f.id);
    expect(ordem).toEqual([3, 1, 2, 4]);
  });
});
