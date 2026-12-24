import { describe, expect, test } from 'bun:test';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { ok, relogioFixo } from '../../../shared-kernel';
import type { LancamentoVisao } from '../domain/lancamento';
import type { RepositoriosLedger } from '../domain/repositorios';
import type { DepsLedger } from './deps';
import { RestaurarLancamento } from './restaurar-lancamento';

const EXCLUIDO_EM = '2026-12-07T15:00:00.000Z';
const MIN = 60_000;

/** Lixeira com uma cópia feita às 15:00; `depoisMs` é quanto passou até o pedido. */
function montar(depoisMs: number) {
  const chamadas = { restaurar: 0, cota: [] as unknown[] };
  const uow: UnidadeDeTrabalho<null> = { executar: (fn) => fn(null) };
  const semFilhos = { dosLancamentos: async () => new Map() };
  const repos = {
    lancamentos: { buscar: async () => ({ id: 7 }) as LancamentoVisao },
    abastecimentos: semFilhos,
    divisoes: semFilhos,
    etiquetas: semFilhos,
    lixeira: {
      excluidoEm: async () => new Date(EXCLUIDO_EM),
      restaurar: async () => {
        chamadas.restaurar++;
        return ok(undefined);
      },
    },
  } as unknown as RepositoriosLedger;
  const deps = {
    repos: () => repos,
    faturaFechada: () => ({ emFaturaFechada: async () => false }),
    relogio: relogioFixo(new Date(Date.parse(EXCLUIDO_EM) + depoisMs).toISOString()),
    guarda: {
      garantirDepois: async (...a: unknown[]) => {
        chamadas.cota.push(a.slice(1));
        return ok(undefined);
      },
    },
  } as unknown as DepsLedger<null>;
  const rodar = () =>
    new RestaurarLancamento(uow, deps).rodar({ id: 7 }, { usuarioId: 1, papel: 'USER', requestId: 'r' });
  return { chamadas, rodar };
}

describe('RestaurarLancamento: prazo de 10 minutos (RN-LAN-13)', () => {
  test('C-01 CA-04: 9 min 59 s depois da exclusão ainda restaura, e conta uma unidade na cota do mês', async () => {
    const m = montar(10 * MIN - 1000);
    const r = await m.rodar();
    expect(r.ok && r.valor.id).toBe(7);
    expect(m.chamadas).toEqual({ restaurar: 1, cota: [[1, 'lancamentosPorMes', 1]] });
  });

  test('C-01 CA-04: 10 min 1 s depois → RESTAURACAO_EXPIRADA, sem tocar na cópia', async () => {
    const m = montar(10 * MIN + 1000);
    const r = await m.rodar();
    expect(r.ok ? 'restaurou' : r.erro.code).toBe('RESTAURACAO_EXPIRADA');
    expect(m.chamadas).toEqual({ restaurar: 0, cota: [] });
  });
});
