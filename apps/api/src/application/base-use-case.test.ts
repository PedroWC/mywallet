import { describe, expect, test } from 'bun:test';
import { ErroDeNegocio, falha, ok, type Result } from '../shared-kernel';
import type { AcaoAuditoria, Auditor, EventoAuditoria } from './auditoria';
import { permitirAnonimo } from './autorizacao';
import { BaseUseCase, type EventoDeUseCase } from './base-use-case';
import type { ContextoExecucao } from './contexto';

type Cx = { id: string };
const CX: Cx = { id: 'cx' };
const ctx: ContextoExecucao = { usuarioId: 1, papel: 'USER', requestId: 'r1', ip: '10.0.0.1' };

function montar() {
  const chamadas = { uow: 0, resultados: [] as Result<unknown, unknown>[], eventos: [] as EventoAuditoria[] };
  const uow = {
    async executar<T, E>(fn: (cx: Cx) => Promise<Result<T, E>>): Promise<Result<T, E>> {
      chamadas.uow++;
      const r = await fn(CX);
      chamadas.resultados.push(r);
      return r;
    },
  };
  const criarAuditor = (_cx: Cx): Auditor => ({
    async registrar(e) {
      chamadas.eventos.push(e);
    },
  });
  return { chamadas, uow, criarAuditor };
}

class Teste extends BaseUseCase<{ negar?: boolean; falhar?: boolean; semEvento?: boolean }, string, Cx> {
  protected override autorizar(entrada: { negar?: boolean }): Result<void> {
    return entrada.negar ? falha(new ErroDeNegocio('PROIBIDO', 'NEGADO', 'não')) : permitirAnonimo();
  }
  protected override async executar(entrada: { falhar?: boolean }): Promise<Result<string>> {
    return entrada.falhar ? falha(new ErroDeNegocio('REGRA', 'X', 'x')) : ok('feito');
  }
  protected override eventoDeAuditoria(
    entrada: { semEvento?: boolean },
    saida: string,
  ): EventoDeUseCase | null {
    return entrada.semEvento ? null : { acao: 'TESTE' as AcaoAuditoria, detalhe: { saida } };
  }
}

describe('BaseUseCase', () => {
  test('autorização negada devolve a falha sem abrir transação', async () => {
    const { chamadas, uow, criarAuditor } = montar();
    const r = await new Teste(uow, criarAuditor).rodar({ negar: true }, ctx);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro.tipo).toBe('PROIBIDO');
    expect(chamadas.uow).toBe(0);
  });

  test('sucesso com evento audita com o ip do contexto', async () => {
    const { chamadas, uow, criarAuditor } = montar();
    const r = await new Teste(uow, criarAuditor).rodar({}, ctx);
    expect(r).toEqual(ok('feito'));
    expect(chamadas.eventos).toEqual([
      { acao: 'TESTE' as AcaoAuditoria, atorId: 1, detalhe: { saida: 'feito' }, ip: '10.0.0.1' },
    ]);
  });

  test('atorId vem de ctx.usuarioId; contexto anônimo audita atorId null', async () => {
    const { chamadas, uow, criarAuditor } = montar();
    const anonimo: ContextoExecucao = { usuarioId: null, papel: null, requestId: 'r2' };
    await new Teste(uow, criarAuditor).rodar({}, anonimo);
    expect(chamadas.eventos).toEqual([
      { acao: 'TESTE' as AcaoAuditoria, atorId: null, detalhe: { saida: 'feito' } },
    ]);
  });

  test('falha não audita e a UoW recebe o Result de falha', async () => {
    const { chamadas, uow, criarAuditor } = montar();
    const r = await new Teste(uow, criarAuditor).rodar({ falhar: true }, ctx);
    expect(r.ok).toBe(false);
    expect(chamadas.eventos).toHaveLength(0);
    expect(chamadas.resultados[0]?.ok).toBe(false);
  });

  test('evento null não chama o auditor', async () => {
    const { chamadas, uow, criarAuditor } = montar();
    const r = await new Teste(uow, criarAuditor).rodar({ semEvento: true }, ctx);
    expect(r.ok).toBe(true);
    expect(chamadas.eventos).toHaveLength(0);
  });
});
