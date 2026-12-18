import { describe, expect, test } from 'bun:test';
import { ErroDeNegocio, falha, ok, type Result } from '../shared-kernel';
import type { AcaoAuditoria, Auditor, EventoAuditoria } from './auditoria';
import { permitirAnonimo } from './autorizacao';
import { BaseUseCase, type EventoDeUseCase } from './base-use-case';
import type { ContextoExecucao } from './contexto';
import { executarComObservacao } from './contexto-observacao';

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

describe('registro de caso de uso (O-02)', () => {
  type Linha = { obj: Record<string, unknown>; msg: string };
  const comLogger = <T>(
    fn: () => Promise<T>,
  ): Promise<{ r: T | undefined; linhas: Linha[]; erro?: unknown }> => {
    const linhas: Linha[] = [];
    const logger = {
      info: (obj: object, msg: string) => linhas.push({ obj: obj as never, msg }),
      warn: () => {},
    };
    return executarComObservacao({ logger: () => logger }, fn).then(
      (r) => ({ r, linhas }),
      (erro: unknown) => ({ r: undefined, linhas, erro }),
    );
  };
  const uso = () => {
    const { uow, criarAuditor } = montar();
    return new Teste(uow, criarAuditor);
  };

  test('CA-41: ok registra caso_de_uso, usuario_id, resultado ok e duracao_ms inteiro', async () => {
    const { linhas } = await comLogger(() => uso().rodar({}, ctx));
    expect(linhas).toHaveLength(1);
    expect(linhas[0]?.msg).toBe('caso_de_uso');
    expect(linhas[0]?.obj).toMatchObject({ caso_de_uso: 'Teste', usuario_id: 1, resultado: 'ok' });
    const d = linhas[0]?.obj.duracao_ms as number;
    expect(Number.isInteger(d) && d >= 0).toBe(true);
  });

  test('CA-42: erro de negócio registra o code e devolve o mesmo Result', async () => {
    const { r, linhas } = await comLogger(() => uso().rodar({ falhar: true }, ctx));
    expect(linhas[0]?.obj.resultado).toBe('X');
    expect(r?.ok).toBe(false);
  });

  test('CA-43: autorização negada registra o code da recusa e não abre transação', async () => {
    const { uow, criarAuditor, chamadas } = montar();
    const { linhas } = await comLogger(() => new Teste(uow, criarAuditor).rodar({ negar: true }, ctx));
    expect(linhas[0]?.obj.resultado).toBe('NEGADO');
    expect(chamadas.uow).toBe(0);
  });

  test('CA-44: exceção registra excecao e propaga', async () => {
    const uow = {
      async executar<T, E>(): Promise<Result<T, E>> {
        throw new Error('explodiu');
      },
    };
    const { linhas, erro } = await comLogger(() =>
      new Teste(uow, () => ({ registrar: async () => {} })).rodar({}, ctx),
    );
    expect((erro as Error).message).toBe('explodiu');
    expect(linhas[0]?.obj.resultado).toBe('excecao');
  });

  test('CA-45: nada da entrada ou da saída vai ao log', async () => {
    const { linhas } = await comLogger(() => uso().rodar({ semEvento: false }, ctx));
    const texto = JSON.stringify(linhas);
    expect(texto).not.toContain('feito');
    expect(Object.keys(linhas[0]?.obj ?? {}).sort()).toEqual([
      'caso_de_uso',
      'duracao_ms',
      'resultado',
      'usuario_id',
    ]);
  });

  test('CA-46: sem contexto de observação não registra nada e o resultado é o mesmo', async () => {
    const r = await uso().rodar({}, ctx);
    expect(r.ok).toBe(true);
  });

  test('logger que lança não muda o resultado', async () => {
    const logger = {
      info: () => {
        throw new Error('log quebrado');
      },
      warn: () => {},
    };
    const r = await executarComObservacao({ logger: () => logger }, () => uso().rodar({}, ctx));
    expect(r.ok).toBe(true);
  });
});
