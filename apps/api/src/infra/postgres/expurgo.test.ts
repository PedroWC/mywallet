import { describe, expect, test } from 'bun:test';
import { relogioFixo } from '../../shared-kernel';
import { agendarExpurgo, expurgarTudo } from './expurgo';
import type { Pool } from './pool';

function montar() {
  const chamadas = { query: 0 };
  let falhar = false;
  let falharNaTabela: string | null = null;
  const cx = {
    query: async (sql: string) => {
      chamadas.query++;
      if (falhar) throw new Error('relation does not exist');
      if (falharNaTabela && sql.includes(`FROM ${falharNaTabela} `)) throw new Error('boom');
      return { rowCount: 3 };
    },
    release: () => {},
  };
  const pool = { connect: async () => cx } as unknown as Pool;
  const logs: Array<[string, object]> = [];
  const logger = {
    info: (o: object, m: string) => void logs.push([`info:${m}`, o]),
    warn: (o: object, m: string) => void logs.push([`warn:${m}`, o]),
  };
  return {
    chamadas,
    pool,
    cx,
    logger,
    logs,
    falhar: () => (falhar = true),
    falharNaTabela: (t: string) => (falharNaTabela = t),
  };
}
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('agendarExpurgo', () => {
  test('executa o expurgo no intervalo e parar() cancela', async () => {
    const m = montar();
    const e = agendarExpurgo({
      pool: m.pool,
      relogio: relogioFixo('2030-06-30T12:00:00Z'),
      logger: m.logger,
      intervaloMs: 10,
      atrasoInicialMs: 5,
    });
    await espera(60);
    e.parar();
    const n = m.chamadas.query;
    expect(n).toBeGreaterThan(0);
    expect(m.logs.some(([k, o]) => k === 'info:expurgo' && 'removidas' in o)).toBe(true);
    await espera(40);
    expect(m.chamadas.query).toBe(n);
  });

  test('falha vira aviso sem derrubar o processo', async () => {
    const m = montar();
    m.falhar();
    const e = agendarExpurgo({
      pool: m.pool,
      relogio: relogioFixo('2030-06-30T12:00:00Z'),
      logger: m.logger,
      intervaloMs: 1000,
      atrasoInicialMs: 1,
    });
    await espera(40);
    e.parar();
    expect(m.logs.filter(([k]) => k === 'warn:falha no expurgo')).toHaveLength(15);
    expect(m.logs[0]).toEqual(['warn:falha no expurgo', { tabela: 'idempotencia', erro: 'Error' }]);
  });
});

describe('expurgarTudo (M-01)', () => {
  const agora = relogioFixo('2030-06-30T12:00:00Z').agora();

  test('CA-12: falha em uma tabela vira aviso com o nome dela e as outras rodam', async () => {
    const m = montar();
    m.falharNaTabela('refresh_token');
    const r = await expurgarTudo(m.cx as never, agora, m.logger);
    expect(r.falhas).toEqual(['refresh_token']);
    expect(Object.keys(r.removidas).sort()).toEqual([
      'auditoria',
      'aviso_cobranca',
      'cadastro_pendente',
      'convite',
      'envio_email',
      'erro_cliente',
      'evento_gateway',
      'idempotencia',
      'lancamento_excluido',
      'lembrete_enviado',
      'limite_de_taxa',
      'lista_de_espera',
      'reset_senha_token',
      'tarefa_gateway',
    ]);
    expect(m.logs).toEqual([['warn:falha no expurgo', { tabela: 'refresh_token', erro: 'Error' }]]);
  });

  test('sem falha devolve a contagem das quinze tabelas', async () => {
    const m = montar();
    const r = await expurgarTudo(m.cx as never, agora, m.logger);
    expect(r.falhas).toEqual([]);
    expect(Object.keys(r.removidas)).toHaveLength(15);
  });
});
