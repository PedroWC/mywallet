import { describe, expect, test } from 'bun:test';
import type { AcaoAuditoria } from '../../../src/application/auditoria';
import { permitirAnonimo } from '../../../src/application/autorizacao';
import { BaseUseCase, type EventoDeUseCase } from '../../../src/application/base-use-case';
import type { ContextoExecucao } from '../../../src/application/contexto';
import { AuditorPostgres } from '../../../src/infra/postgres/auditor-postgres';
import type { Conexao } from '../../../src/infra/postgres/conexao';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { ErroDeNegocio, falha, ok, type Result } from '../../../src/shared-kernel';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';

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
    await executar(cx, 'INSERT INTO auditoria (acao) VALUES (:acao)', { acao: `DADO_${e.acao}` });
    return e.falharDepois ? falha(new ErroDeNegocio('REGRA', 'X', 'x')) : ok(undefined);
  }
  protected override eventoDeAuditoria(e: { acao: string }): EventoDeUseCase {
    return { acao: e.acao as AcaoAuditoria, detalhe: { a: 1 } };
  }
}

async function contar(acao: string): Promise<number> {
  const { pool } = await obterBancoDeTeste();
  const [l] = await consultar<{ N: number }>(pool, 'SELECT COUNT(*) AS n FROM auditoria WHERE acao = :acao', {
    acao,
  });
  return l?.N ?? -1;
}

describe('AuditorPostgres via BaseUseCase', () => {
  test('grava a auditoria com detalhe JSON e ip', async () => {
    const { pool } = await obterBancoDeTeste();
    const uc = new Auditado(new UnitOfWorkPostgres(pool), (cx) => new AuditorPostgres(cx));
    const acao = `T_${crypto.randomUUID().slice(0, 8)}`;
    expect((await uc.rodar({ acao, falharDepois: false }, ctx)).ok).toBe(true);
    const linhas = await consultar<{ A: string; IP: string }>(
      pool,
      `SELECT detalhe->>'a' AS a, ip FROM auditoria WHERE acao = :acao`,
      { acao },
    );
    expect(linhas).toEqual([{ A: '1', IP: '127.0.0.1' }]);
  });

  test('falha após inserir dado não deixa auditoria nem dado', async () => {
    const { pool } = await obterBancoDeTeste();
    const uc = new Auditado(new UnitOfWorkPostgres(pool), (cx) => new AuditorPostgres(cx));
    const acao = `T_${crypto.randomUUID().slice(0, 8)}`;
    expect((await uc.rodar({ acao, falharDepois: true }, ctx)).ok).toBe(false);
    expect(await contar(acao)).toBe(0);
    expect(await contar(`DADO_${acao}`)).toBe(0);
  });
});
