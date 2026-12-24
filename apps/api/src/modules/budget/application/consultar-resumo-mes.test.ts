import { describe, expect, test } from 'bun:test';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { ok, relogioFixo } from '../../../shared-kernel';
import type { AgregadosDoMes, ConsultaResumoMes } from '../domain';
import { ConsultarResumoMes } from './consultar-resumo-mes';

const AGREGADOS: AgregadosDoMes = {
  receitas: 0,
  despesasFixas: 0,
  despesasVariaveis: 0,
  estornos: 0,
  variaveisAteHoje: 0,
  estornosAteHoje: 0,
  aportes: 0,
  gastoDiario: [],
  porMeio: [],
  porResponsavel: [],
  porCategoria: [],
  consumoPorGrupo: { NECESSIDADES: 0, DESEJOS: 0, POUPANCA_DIVIDAS: 0 },
  naoClassificado: 0,
  fixosPendentes: 0,
  pendentesClassificacao: 0,
};

describe('ConsultarResumoMes', () => {
  test('revisão final #12, TETO CA-01: com os tetos desligados nada deles é consultado; abre o retrato único (somente leitura) antes de qualquer consulta', async () => {
    const ordem: string[] = [];
    const uow: UnidadeDeTrabalho<'cx'> = { executar: (fn) => fn('cx') };
    const consulta: ConsultaResumoMes = {
      iniciarRetrato: async () => {
        ordem.push('retrato');
      },
      agregar: async () => {
        ordem.push('agregar');
        return AGREGADOS;
      },
      consumoPorCategoria: async () => {
        throw new Error('não usado com o recurso desligado');
      },
    };
    const caso = new ConsultarResumoMes(uow, {
      guarda: { garantirFuncionalidade: async () => ok(undefined) },
      consulta: () => consulta,
      anual: () => {
        throw new Error('não usado');
      },
      cadastros: () => ({
        categoria: async () => null,
        categorias: async () => [],
        preferencias: async () => {
          ordem.push('preferencias');
          return {
            toleranciaDias: 3,
            fuso: 'America/Campo_Grande',
            modoOrcamento: false,
            incluirTerceirosNoSaldo: true,
            usarLlm: false,
            convencaoCompetencia: 'INICIO_CICLO' as const,
            tetoPorCategoria: false,
            pctNecessidades: 50,
            pctDesejos: 30,
            pctPoupanca: 20,
            lembrarFaturas: false,
            lembrarFixos: false,
          };
        },
      }),
      aReceber: () => ({
        totalAReceber: async () => {
          ordem.push('aReceber');
          return 8290;
        },
      }),
      reserva: () =>
        ({
          registrosDeMeta: async () => {
            ordem.push('metas');
            return [];
          },
        }) as never,
      metas: () => ({ definir: async () => {} }),
      tetos: () => {
        throw new Error('não usado');
      },
      relogio: relogioFixo('2026-12-07T15:00:00Z'),
    });
    const r = await caso.rodar({ competencia: '2026-12' }, { usuarioId: 1, papel: 'USER', requestId: 't' });
    expect(r.ok).toBe(true);
    expect(ordem).toEqual(['retrato', 'preferencias', 'agregar', 'aReceber', 'metas']);
    if (r.ok) expect(r.valor).toMatchObject({ aReceber: 8290, tetos: null });
  });
});
