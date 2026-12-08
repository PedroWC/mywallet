import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import { ok, type Result } from '../shared-kernel';
import { ACOES_AUDITORIA } from './auditoria';
import { auditorNulo, CasoDeUsoFinanceiro } from './caso-de-uso-financeiro';
import type { ContextoExecucao } from './contexto';

type Cx = { id: string };

class Teste extends CasoDeUsoFinanceiro<null, number, Cx> {
  recebido: number | null = null;
  protected override async executarPara(_e: null, usuarioId: number): Promise<Result<number>> {
    this.recebido = usuarioId;
    return ok(usuarioId);
  }
}

class ComEvento extends Teste {
  protected override eventoDeAuditoria() {
    return { acao: ACOES_AUDITORIA.AUTH_LOGOUT };
  }
}

function uowFalso() {
  const estado = { uow: 0 };
  const uow = {
    async executar<T, E>(fn: (cx: Cx) => Promise<Result<T, E>>): Promise<Result<T, E>> {
      estado.uow++;
      return fn({ id: 'cx' });
    },
  };
  return { estado, uow };
}

const admin: ContextoExecucao = { usuarioId: 7, papel: 'ADMIN', requestId: 'r' };

describe('CasoDeUsoFinanceiro', () => {
  afterEach(() => {
    spyOn(auditorNulo, 'registrar').mockRestore();
  });

  test('anônimo: NAO_AUTENTICADO sem abrir UoW', async () => {
    const { estado, uow } = uowFalso();
    const r = await new Teste(uow).rodar(null, { usuarioId: null, papel: null, requestId: 'r' });
    expect(!r.ok && r.erro.code).toBe('NAO_AUTENTICADO');
    expect(estado.uow).toBe(0);
  });

  test('ADMIN usa o próprio usuarioId e nenhum evento é auditado', async () => {
    const espiao = spyOn(auditorNulo, 'registrar');
    const caso = new Teste(uowFalso().uow);
    const r = await caso.rodar(null, admin);
    expect(r.ok && r.valor).toBe(7);
    expect(caso.recebido).toBe(7);
    expect(espiao).not.toHaveBeenCalled();
  });

  test('evento emitido por subclasse só chega ao auditor nulo', async () => {
    const espiao = spyOn(auditorNulo, 'registrar');
    await new ComEvento(uowFalso().uow).rodar(null, admin);
    expect(espiao).toHaveBeenCalledTimes(1);
  });
});
