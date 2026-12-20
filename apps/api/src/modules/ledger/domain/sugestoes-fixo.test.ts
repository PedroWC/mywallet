import { describe, expect, test } from 'bun:test';
import { Competencia } from '../../../shared-kernel';
import { detectarAumentos, type LancamentoCandidato, sugerirFixos } from './sugestoes-fixo';

const c = (a: number, m: number) => Competencia.de(a, m);
const atual = c(2026, 12);
const cand = (
  comp: Competencia,
  valor: number,
  extra: Partial<LancamentoCandidato> = {},
): LancamentoCandidato => ({
  estabelecimentoNormalizado: 'netflix',
  estabelecimento: 'Netflix',
  competencia: comp,
  valor,
  categoriaId: 3,
  meioPagamentoId: 1,
  responsavelId: 1,
  dia: 12,
  ...extra,
});
const tresMeses = (valores: [number, number, number], extra: Partial<LancamentoCandidato> = {}) => [
  cand(c(2026, 10), valores[0], extra),
  cand(c(2026, 11), valores[1], extra),
  cand(c(2026, 12), valores[2], extra),
];

describe('T2-O2 CA-13: sugerirFixos (#5)', () => {
  test('3 meses seguidos com valor parecido viram sugestão, com a mediana', () => {
    const r = sugerirFixos({ atual, candidatos: tresMeses([4490, 4590, 4690]), fixosAtivos: [] });
    expect(r).toEqual([
      {
        estabelecimento: 'Netflix',
        valorMediano: 4590,
        meses: ['2026-10', '2026-11', '2026-12'],
        categoriaId: 3,
        meioPagamentoId: 1,
        responsavelId: 1,
        diaMes: 12,
      },
    ]);
  });

  test('só 2 meses, buraco no meio ou sequência parada há mais de um mês não sugerem', () => {
    expect(
      sugerirFixos({ atual, candidatos: tresMeses([4500, 4500, 4500]).slice(1), fixosAtivos: [] }),
    ).toEqual([]);
    expect(
      sugerirFixos({
        atual,
        candidatos: [cand(c(2026, 8), 4500), cand(c(2026, 10), 4500), cand(c(2026, 12), 4500)],
        fixosAtivos: [],
      }),
    ).toEqual([]);
    expect(
      sugerirFixos({
        atual: c(2027, 3),
        candidatos: tresMeses([4500, 4500, 4500]),
        fixosAtivos: [],
      }),
    ).toEqual([]);
  });

  test('sequência que terminou no mês anterior ainda sugere', () => {
    const r = sugerirFixos({ atual: c(2027, 1), candidatos: tresMeses([4500, 4500, 4500]), fixosAtivos: [] });
    expect(r).toHaveLength(1);
  });

  test('valor fora de ±10% da mediana não sugere', () => {
    expect(sugerirFixos({ atual, candidatos: tresMeses([4500, 4500, 9000]), fixosAtivos: [] })).toEqual([]);
  });

  test('mais de um lançamento no mesmo mês (compra frequente) não sugere', () => {
    const r = sugerirFixos({
      atual,
      candidatos: [...tresMeses([4500, 4500, 4500]), cand(c(2026, 12), 4500, { dia: 20 })],
      fixosAtivos: [],
    });
    expect(r).toEqual([]);
  });

  test('já existe fixo ativo do mesmo estabelecimento: não sugere', () => {
    const r = sugerirFixos({
      atual,
      candidatos: tresMeses([4500, 4500, 4500]),
      fixosAtivos: [{ estabelecimento: 'NETFLIX.COM' }, { estabelecimento: 'netflix' }],
    });
    expect(r).toEqual([]);
  });
});

describe('T2-O2 CA-14: detectarAumentos (#5)', () => {
  const rec = [{ id: 1, descricao: 'Internet' }];
  const u = (comp: Competencia, valor: number) => ({ recorrenciaId: 1, competencia: comp, valor });

  test('sobe 5% ou mais sobre o lançamento anterior: avisa', () => {
    expect(
      detectarAumentos({ atual, fixos: rec, ultimos: [u(c(2026, 12), 10500), u(c(2026, 11), 10000)] }),
    ).toEqual([
      { recorrenciaId: 1, descricao: 'Internet', valorAnterior: 10000, valorAtual: 10500, percentual: 5 },
    ]);
  });

  test('abaixo de 5%, queda ou igual: não avisa', () => {
    for (const v of [10499, 9000, 10000]) {
      expect(
        detectarAumentos({ atual, fixos: rec, ultimos: [u(c(2026, 12), v), u(c(2026, 11), 10000)] }),
      ).toEqual([]);
    }
  });

  test('um só lançamento ou sequência antiga: não avisa', () => {
    expect(detectarAumentos({ atual, fixos: rec, ultimos: [u(c(2026, 12), 99999)] })).toEqual([]);
    expect(
      detectarAumentos({
        atual: c(2027, 6),
        fixos: rec,
        ultimos: [u(c(2026, 12), 20000), u(c(2026, 11), 10000)],
      }),
    ).toEqual([]);
  });
});
