import { describe, expect, test } from 'bun:test';
import { permitirAnonimo } from '../../application/autorizacao';
import { BaseUseCase } from '../../application/base-use-case';
import { ok, type Result, relogioFixo } from '../../shared-kernel';
import { criarLogger } from '../logger';
import { criarApp } from './app';

class CasoDeTeste extends BaseUseCase<null, string, null> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }
  protected override async executar(): Promise<Result<string>> {
    return ok('x');
  }
}

describe('O-02: linha de caso de uso na requisição', () => {
  test('CA-47: traz o mesmo request_id da requisição e da resposta', async () => {
    const linhas: string[] = [];
    const logger = criarLogger('info', { write: (s: string) => void linhas.push(s) });
    const uso = new CasoDeTeste({ executar: (fn) => fn(null) }, () => ({ registrar: async () => {} }));
    const app = criarApp({
      logger,
      prontidao: async () => true,
      relogio: relogioFixo('2026-12-07T12:00:00Z'),
      montarRotasV1: (v1) => {
        v1.get('/u', async (c) => {
          await uso.rodar(null, { usuarioId: 7, papel: 'USER', requestId: 'r' });
          return c.json({});
        });
      },
    });
    const res = await app.request('/api/v1/u');
    const regs = linhas.map((l) => JSON.parse(l) as Record<string, unknown>);
    const uc = regs.find((r) => r.msg === 'caso_de_uso');
    const req = regs.find((r) => r.msg === 'requisicao');
    expect(uc?.request_id).toBe(res.headers.get('x-request-id'));
    expect(uc?.request_id).toBe(req?.request_id);
    expect(uc?.usuario_id).toBe(7);
  });
});
