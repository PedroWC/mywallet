import { describe, expect, test } from 'bun:test';
import { ok, type Result } from '../shared-kernel';
import { CasoDeUsoFinanceiro } from './caso-de-uso-financeiro';
import type { ContextoExecucao } from './contexto';

type Cx = { id: string };

class Teste extends CasoDeUsoFinanceiro<null, number, Cx> {
  recebido: number | null = null;
  eventoParaTeste(ctx: ContextoExecucao) {
    return this.eventoDeAuditoria(null, 1, ctx);
  }
  protected override async executarPara(_e: null, usuarioId: number): Promise<Result<number>> {
    this.recebido = usuarioId;
    return ok(usuarioId);
  }
}

function montar() {
  const estado = { uow: 0 };
  const uow = {
    async executar<T, E>(fn: (cx: Cx) => Promise<Result<T, E>>): Promise<Result<T, E>> {
      estado.uow++;
      return fn({ id: 'cx' });
    },
  };
  return { estado, caso: new Teste(uow) };
}

describe('CasoDeUsoFinanceiro', () => {
  test('anônimo: NAO_AUTENTICADO sem abrir UoW', async () => {
    const { estado, caso } = montar();
    const ctx: ContextoExecucao = { usuarioId: null, papel: null, requestId: 'r' };
    const r = await caso.rodar(null, ctx);
    expect(!r.ok && r.erro.code).toBe('NAO_AUTENTICADO');
    expect(estado.uow).toBe(0);
  });
  test('ADMIN usa o próprio usuarioId e não gera auditoria', async () => {
    const { caso } = montar();
    const r = await caso.rodar(null, { usuarioId: 7, papel: 'ADMIN', requestId: 'r' });
    expect(r.ok && r.valor).toBe(7);
    expect(caso.recebido).toBe(7);
    expect(caso.eventoParaTeste({ usuarioId: 7, papel: 'ADMIN', requestId: 'r' })).toBeNull();
  });
});
