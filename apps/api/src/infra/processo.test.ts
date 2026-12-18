import { describe, expect, mock, test } from 'bun:test';
import { instalarTratadoresDeProcesso } from './processo';

function montar(
  encerrar: (sinal: string, codigo: number) => Promise<void> = async () => {},
  prazoMs?: number,
) {
  const tratadores = new Map<string, (arg: unknown) => void>();
  const processo = {
    on: (evento: string, fn: (arg: unknown) => void) => void tratadores.set(evento, fn),
    exit: mock((_codigo?: number) => undefined as never),
  };
  const fatais: Array<[object, string]> = [];
  const logger = { fatal: (o: object, m: string) => void fatais.push([o, m]) };
  const encerrarMock = mock(encerrar);
  instalarTratadoresDeProcesso({
    processo: processo as never,
    logger,
    encerrar: encerrarMock,
    ...(prazoMs === undefined ? {} : { prazoMs }),
  });
  return { tratadores, processo, fatais, encerrar: encerrarMock };
}

describe('instalarTratadoresDeProcesso (E-02)', () => {
  test('CA-16: uncaughtException loga fatal com o erro e encerra com código 1', () => {
    const m = montar();
    const erro = new Error('boom');
    m.tratadores.get('uncaughtException')?.(erro);
    expect(m.fatais).toHaveLength(1);
    const [[o, msg]] = m.fatais as [[{ err: { type: string; stack: string } }, string]];
    expect(msg).toBe('excecao nao capturada');
    expect(o.err.type).toBe('Error');
    expect(o.err.stack).toContain('processo.test.ts');
    expect(o.err.stack.split('\n').every((l) => /^\s+at /.test(l))).toBe(true);
    expect(m.encerrar).toHaveBeenCalledWith('uncaughtException', 1);
  });

  test('CA-17: unhandledRejection com Error e com valor que não é Error loga fatal e encerra com 1', () => {
    const m = montar();
    const handler = m.tratadores.get('unhandledRejection');
    const erro = new Error('rejeitada');
    handler?.(erro);
    handler?.('texto solto');
    expect(m.fatais.map(([o]) => (o as { err: { type: string } }).err.type)).toEqual(['Error', 'string']);
    expect(m.fatais.every(([, msg]) => msg === 'promessa rejeitada sem tratamento')).toBe(true);
    expect(m.encerrar).toHaveBeenCalledTimes(2);
    expect(m.encerrar).toHaveBeenCalledWith('unhandledRejection', 1);
  });

  test('CA-18: se o encerramento não termina, força process.exit(1) depois do prazo', async () => {
    const m = montar(() => new Promise<void>(() => {}), 5);
    m.tratadores.get('uncaughtException')?.(new Error('x'));
    expect(m.processo.exit).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 30));
    expect(m.processo.exit).toHaveBeenCalledWith(1);
  });

  test('CA-33: o log fatal não leva mensagem, causa nem propriedades do erro, nem o valor rejeitado', () => {
    const m = montar();
    const erro = Object.assign(new Error('falha na fatura R$ 1.234,56 de ana@exemplo.com'), {
      cause: { token: 'segredo-abc' },
      config: { email: 'ana@exemplo.com' },
    });
    m.tratadores.get('uncaughtException')?.(erro);
    m.tratadores.get('unhandledRejection')?.('reject de R$ 99,00');
    m.tratadores.get('unhandledRejection')?.({ lancamento: 'Farmácia 45,00' });
    const saida = JSON.stringify(m.fatais);
    for (const proibido of ['1.234,56', 'ana@exemplo.com', 'segredo-abc', 'R$ 99,00', 'Farmácia']) {
      expect(saida).not.toContain(proibido);
    }
  });

  test('o código SQLSTATE de um erro do banco vai ao log (ajuda a diagnosticar)', () => {
    const m = montar();
    m.tratadores.get('uncaughtException')?.(Object.assign(new Error('x'), { code: '57P01' }));
    const registro = m.fatais[0]?.[0] as { err: { code?: string } } | undefined;
    expect(registro?.err.code).toBe('57P01');
  });
});
