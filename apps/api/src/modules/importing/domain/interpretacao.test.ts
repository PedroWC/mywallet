import { describe, expect, test } from 'bun:test';
import { PALAVRAS_ESTORNO_PADRAO, PALAVRAS_RECEITA_PADRAO } from '@extrato/shared';
import { interpretarPlanilha } from './interpretacao';
import type { AbaBruta, LinhaBruta, PlanilhaLida } from './planilha';

const CAB = ['Data', 'Estabelecimento', 'Valor', 'Proprietário', 'Categoria', 'isPg', 'Obs'];
const l = (numero: number, valores: LinhaBruta['valores']): LinhaBruta => ({ numero, valores });

function novembro(extra: LinhaBruta[] = []): AbaBruta {
  return {
    nome: 'Novembro26',
    linhas: [
      l(1, ['Extrato']),
      l(2, CAB),
      l(3, [{ data: '2026-11-03' }, ' Mercado Bom ', 45.9, 'Nubank', 'mercado', 'pg', null]),
      l(4, ['5 de novembro de 2026', 'Salário novembro', -5000, 'Conta', null, null, null]),
      l(5, ['06/11/2026', 'Padaria', 'R$ -', 'Nubank', null, null, null]),
      l(6, ['07/11/2026', 'Dentista', 'R$ 300,00', 'C6', '?', null, 'Tirado da reserva']),
      l(7, ['#REF!', 'Farmácia', 12, 'Nubank', null, null, null]),
      l(8, [null, 'Total fatura', 1234.5, null, null, null, null]),
      l(9, ['08/11/2026', 'Aluguel', 1500, 'Nubank', '50% - Necessidades', null, 'FIXO']),
      l(10, ['09/11/2026', 'Pix João', '-45,90', 'Conta', null, null, '02/04']),
      l(11, ['10/11/2026', 'Loja', '#REF!', 'C6', null, null, null]),
      ...extra,
    ],
  };
}

const resumo: AbaBruta = { nome: 'Resumo', linhas: [l(1, CAB), l(2, ['01/11/2026', 'X', 1, 'Nubank'])] };

const config = {
  categorias: [
    { id: 7, nome: 'Mercado' },
    { id: 8, nome: 'Saúde' },
  ],
  palavras: { receita: PALAVRAS_RECEITA_PADRAO, estorno: PALAVRAS_ESTORNO_PADRAO },
};

function interpretar(p: PlanilhaLida) {
  const r = interpretarPlanilha(p, config);
  if (!r.ok) throw new Error(r.erro.code);
  return r.valor;
}

describe('interpretarPlanilha (UC-14, RF-IMP)', () => {
  const r = interpretar({ abas: [resumo, novembro()] });
  const porLinha = (n: number) => r.linhas.find((x) => x.linha === n);

  test('RN-IMP-01: só a aba mensal entra, com competência e contagem', () => {
    expect(r.abas).toHaveLength(1);
    expect(r.abas[0]?.nome).toBe('Novembro26');
    expect(r.abas[0]?.competencia.toString()).toBe('2026-11');
    expect(r.abas[0]?.linhas).toBe(5);
    expect(r.linhas.map((x) => x.linha)).toEqual([3, 4, 6, 9, 10]);
  });

  test('RN-IMP-08: despesa com pg vira conferida e categoria casada pelo nome', () => {
    expect(porLinha(3)).toEqual({
      aba: 'Novembro26',
      competencia: expect.anything(),
      linha: 3,
      data: '2026-11-03',
      estabelecimento: 'Mercado Bom',
      valor: 4590,
      tipo: 'DESPESA',
      proprietario: 'Nubank',
      categoriaId: 7,
      conferido: true,
      pagoComReserva: false,
      observacao: null,
      textoChave: 'Novembro26|2026-11-03|Mercado Bom|4590|3',
    });
  });

  test('HU-25 #3 / RN-IMP-03: salário negativo vira RECEITA com valor positivo', () => {
    expect(porLinha(4)).toMatchObject({
      tipo: 'RECEITA',
      valor: 500000,
      data: '2026-11-05',
      conferido: false,
    });
    expect(porLinha(4)?.textoChave).toBe('Novembro26|2026-11-05|Salário novembro|-500000|4');
  });

  test('RN-IMP-09: "Tirado da reserva" em despesa marca pagoComReserva; "?" não é problema', () => {
    expect(porLinha(6)).toMatchObject({
      tipo: 'DESPESA',
      valor: 30000,
      pagoComReserva: true,
      categoriaId: null,
      observacao: 'Tirado da reserva',
    });
  });

  test('RN-IMP-07: FIXO e 02/04 não têm tratamento especial', () => {
    expect(porLinha(9)).toMatchObject({
      tipo: 'DESPESA',
      valor: 150000,
      observacao: 'FIXO',
      categoriaId: null,
    });
    expect(porLinha(10)).toMatchObject({ tipo: 'ESTORNO', valor: 4590, observacao: '02/04' });
  });

  test('RN-IMP-04: "R$ -" e rodapé sem data e sem proprietário são ignorados', () => {
    expect(r.ignoradas).toBe(2);
    expect(porLinha(5)).toBeUndefined();
    expect(porLinha(8)).toBeUndefined();
  });

  test('RN-IMP-05: problemas com a linha do Excel; negativo ambíguo segue importado', () => {
    expect(r.problemas).toEqual([
      { aba: 'Novembro26', linha: 7, motivo: 'DATA_INVALIDA' },
      { aba: 'Novembro26', linha: 9, motivo: 'CATEGORIA_NAO_ENCONTRADA' },
      { aba: 'Novembro26', linha: 10, motivo: 'NEGATIVO_AMBIGUO' },
      { aba: 'Novembro26', linha: 11, motivo: 'VALOR_INVALIDO' },
    ]);
  });

  test('HU-25 #1: proprietários distintos com contagem', () => {
    expect(r.proprietarios).toEqual([
      { valor: 'Nubank', linhas: 2 },
      { valor: 'Conta', linhas: 2 },
      { valor: 'C6', linhas: 1 },
    ]);
  });

  test('RN-IMP-06: textoChave muda quando a linha muda', () => {
    const outra = interpretar({
      abas: [
        {
          nome: 'Novembro26',
          linhas: [
            l(2, CAB),
            l(4, [{ data: '2026-11-03' }, 'Mercado Bom', 45.9, 'Nubank', null, null, null]),
          ],
        },
      ],
    });
    expect(outra.linhas[0]?.textoChave).toBe('Novembro26|2026-11-03|Mercado Bom|4590|4');
    expect(outra.linhas[0]?.textoChave).not.toBe(porLinha(3)?.textoChave);
  });

  test('"Tirado da reserva" em receita não marca pagoComReserva', () => {
    const x = interpretar({
      abas: [
        {
          nome: 'Dezembro26',
          linhas: [l(1, CAB), l(2, ['01/12/2026', 'Salário', -10, 'Conta', null, null, 'tirado da reserva'])],
        },
      ],
    });
    expect(x.linhas[0]).toMatchObject({ tipo: 'RECEITA', pagoComReserva: false });
  });

  test('sem aba mensal com cabeçalho → PLANILHA_SEM_ABAS', () => {
    const semCab = { nome: 'Outubro26', linhas: [l(1, ['a', 'b'])] };
    const res = interpretarPlanilha({ abas: [resumo, semCab] }, config);
    expect(res.ok).toBe(false);
    if (!res.ok)
      expect(res.erro).toMatchObject({
        tipo: 'REGRA',
        code: 'PLANILHA_SEM_ABAS',
        mensagem: 'Nenhuma aba mensal reconhecida na planilha.',
      });
  });
});
