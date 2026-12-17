import { describe, expect, test } from 'bun:test';
import { Competencia } from '../../../shared-kernel';
import type { AgregadosDoMes } from './agregados';
import { calcularResumo } from './resumo';

const vazio: AgregadosDoMes = {
  receitas: 0,
  despesasFixas: 0,
  despesasVariaveis: 0,
  estornos: 0,
  variaveisAteHoje: 0,
  estornosAteHoje: 0,
  aportes: 0,
  porMeio: [],
  porResponsavel: [],
  porCategoria: [],
  consumoPorGrupo: { NECESSIDADES: 0, DESEJOS: 0, POUPANCA_DIVIDAS: 0 },
  naoClassificado: 0,
  fixosPendentes: 0,
  pendentesClassificacao: 0,
  gastoDiario: [],
};

const agregados: AgregadosDoMes = {
  ...vazio,
  receitas: 680250,
  despesasFixas: 150000,
  despesasVariaveis: 120000,
  estornos: 20000,
  variaveisAteHoje: 104400,
  estornosAteHoje: 10000,
  aportes: 50000,
};
const dez = Competencia.de(2026, 12);

describe('calcularResumo (RN-MES-03..05, HU-16)', () => {
  test('RN-MES-03/04/05, HU-16 #1: mês atual com despesas, saldo, gasto por dia e projeção', () => {
    const r = calcularResumo(agregados, { competencia: dez, hoje: '2026-12-10', aReceber: 0 });
    expect(r).toMatchObject({
      competencia: '2026-12',
      periodo: 'ATUAL',
      receitas: 680250,
      fixos: 150000,
      variaveis: 100000,
      despesas: 250000,
      aportes: 50000,
      saldo: 380250,
      gastoPorDia: 9440,
      projecao: 442640,
    });
  });

  test('revisão final #5 / RN-MES-05: cartão com fechamento — só o mês civil de hoje entra no gasto por dia', () => {
    // Fechamento 25: compra de 26/11 (10000) entra na competência 12, mas fica fora do gasto por dia;
    // compra de 02/12 (5000) entra. Hoje 03/12.
    const r = calcularResumo(
      { ...vazio, despesasFixas: 40000, despesasVariaveis: 15000, variaveisAteHoje: 5000 },
      { competencia: dez, hoje: '2026-12-03', aReceber: 0 },
    );
    expect(r.variaveis).toBe(15000);
    expect(r.despesas).toBe(55000);
    expect(r.gastoPorDia).toBe(1667);
    // Arredonda só no fim: 40000 + round(5000 × 31 ÷ 3) = 40000 + 51667.
    expect(r.projecao).toBe(91667);
  });

  test('revisão final #5: projeção arredonda só no fim (não multiplica o gasto por dia arredondado)', () => {
    const r = calcularResumo(
      { ...vazio, despesasVariaveis: 10000, variaveisAteHoje: 10000 },
      { competencia: dez, hoje: '2026-12-03', aReceber: 0 },
    );
    expect(r.gastoPorDia).toBe(3333);
    expect(r.projecao).toBe(103333);
  });

  test('HU-16 #5: mês passado usa o total real e oculta a projeção', () => {
    const r = calcularResumo(agregados, { competencia: dez, hoje: '2027-01-05', aReceber: 0 });
    expect(r.periodo).toBe('PASSADO');
    expect(r.gastoPorDia).toBe(3226);
    expect(r.projecao).toBeNull();
    expect(r.saldo).toBe(380250);
  });

  test('mês futuro oculta gasto por dia e projeção', () => {
    const r = calcularResumo(agregados, { competencia: dez, hoje: '2026-11-30', aReceber: 0 });
    expect(r.periodo).toBe('FUTURO');
    expect(r.gastoPorDia).toBeNull();
    expect(r.projecao).toBeNull();
  });

  test('repassa listas, a receber e pendências', () => {
    const r = calcularResumo(
      {
        ...vazio,
        porMeio: [{ id: 1, nome: 'C6', tipo: 'CREDITO', total: 5 }],
        porResponsavel: [{ id: 2, nome: 'Mãe', titular: false, total: 7 }],
        porCategoria: [{ id: null, nome: null, total: 3 }],
        fixosPendentes: 2,
        pendentesClassificacao: 4,
      },
      { competencia: dez, hoje: '2026-12-01', aReceber: 10000 },
    );
    expect(r.aReceber).toBe(10000);
    expect(r.porMeio).toEqual([{ id: 1, nome: 'C6', tipo: 'CREDITO', total: 5 }]);
    expect(r.porResponsavel).toEqual([{ id: 2, nome: 'Mãe', titular: false, total: 7 }]);
    expect(r.porCategoria).toEqual([{ id: null, nome: null, total: 3 }]);
    expect(r.fixosPendentes).toBe(2);
    expect(r.pendentesClassificacao).toBe(4);
    expect(r.gastoPorDia).toBe(0);
    expect(r.projecao).toBe(0);
  });
});

describe('calcularResumo: gastoDiario (RN-MES-08)', () => {
  const comGasto = { ...vazio, gastoDiario: [{ dia: 3, total: 4500 }] };

  test('RN-MES-08: calcularResumo repassa gastoDiario no mês atual e no passado', () => {
    const atual = calcularResumo(comGasto, { competencia: dez, hoje: '2026-12-10', aReceber: 0 });
    expect(atual.gastoDiario).toEqual([{ dia: 3, total: 4500 }]);
    const passado = calcularResumo(comGasto, { competencia: dez, hoje: '2027-01-10', aReceber: 0 });
    expect(passado.gastoDiario).toEqual([{ dia: 3, total: 4500 }]);
  });

  test('RN-MES-08: mês futuro não tem gastoDiario', () => {
    const r = calcularResumo(comGasto, { competencia: dez, hoje: '2026-11-10', aReceber: 0 });
    expect(r.gastoDiario).toEqual([]);
  });
});
