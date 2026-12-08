import { describe, expect, test } from 'bun:test';
import type { AcaoAuditoria } from '../../../src/application/auditoria';
import { permitirAnonimo } from '../../../src/application/autorizacao';
import { BaseUseCase, type EventoDeUseCase } from '../../../src/application/base-use-case';
import type { ContextoExecucao } from '../../../src/application/contexto';
import { AuditorOracle } from '../../../src/infra/oracle/auditor-oracle';
import type { Conexao } from '../../../src/infra/oracle/conexao';
import { UnitOfWorkOracle } from '../../../src/infra/oracle/unit-of-work';
import { ErroDeNegocio, falha, ok, type Result } from '../../../src/shared-kernel';
import { obterOracleDeTeste } from '../../support/oracle';

const ctx: ContextoExecucao = { usuarioId: 1, papel: 'USER', requestId: 'r', ip: '127.0.0.1' };

class Auditado extends BaseUseCase<{ acao: string; falharDepois: boolean }, void, Conexao> {
  protected override autorizar(): Result<void> {
    return permitirAnonimo();
  }
  protected override async executar(
    e: { acao: string; falharDepois: boolean },
    _ctx: ContextoExecucao,
    cx: Conexao,
  ): Promise<Result<void>> {
    await cx.execute('INSERT INTO auditoria (acao) VALUES (:acao)', { acao: `DADO_${e.acao}` });
    return e.falharDepois ? falha(new ErroDeNegocio('REGRA', 'X', 'x')) : ok(undefined);
  }
  protected override eventoDeAuditoria(e: { acao: string }): EventoDeUseCase {
    return { acao: e.acao as AcaoAuditoria, detalhe: { a: 1 } };
  }
}

async function contar(acao: string): Promise<number> {
  const { pool } = await obterOracleDeTeste();
  const cx = await pool.getConnection();
  try {
    const r = await cx.execute<{ N: number }>('SELECT COUNT(*) AS n FROM auditoria WHERE acao = :acao', {
      acao,
    });
    return r.rows?.[0]?.N ?? -1;
  } finally {
    await cx.close();
  }
}

describe('AuditorOracle via BaseUseCase', () => {
  test('grava a auditoria com detalhe JSON e ip', async () => {
    const { pool } = await obterOracleDeTeste();
    const uc = new Auditado(new UnitOfWorkOracle(pool), (cx) => new AuditorOracle(cx));
    const acao = `T_${crypto.randomUUID().slice(0, 8)}`;
    expect((await uc.rodar({ acao, falharDepois: false }, ctx)).ok).toBe(true);
    const cx = await pool.getConnection();
    try {
      const r = await cx.execute<{ A: string; IP: string }>(
        `SELECT JSON_VALUE(detalhe, '$.a') AS a, ip FROM auditoria WHERE acao = :acao`,
        { acao },
      );
      expect(r.rows).toEqual([{ A: '1', IP: '127.0.0.1' }]);
    } finally {
      await cx.close();
    }
  });

  test('falha após inserir dado não deixa auditoria nem dado', async () => {
    const { pool } = await obterOracleDeTeste();
    const uc = new Auditado(new UnitOfWorkOracle(pool), (cx) => new AuditorOracle(cx));
    const acao = `T_${crypto.randomUUID().slice(0, 8)}`;
    expect((await uc.rodar({ acao, falharDepois: true }, ctx)).ok).toBe(false);
    expect(await contar(acao)).toBe(0);
    expect(await contar(`DADO_${acao}`)).toBe(0);
  });
});
