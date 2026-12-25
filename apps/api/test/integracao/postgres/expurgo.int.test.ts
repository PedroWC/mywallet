import { describe, expect, test } from 'bun:test';
import { ACOES_AUDITORIA } from '../../../src/application/auditoria';
import {
  expurgarAuditoriaLoginFalha,
  expurgarAvisosDeCobranca,
  expurgarConvitesNaoAceitos,
  expurgarEnviosDeEmail,
  expurgarErrosCliente,
  expurgarEventosDoGateway,
  expurgarIdempotencia,
  expurgarLancamentosExcluidos,
  expurgarLembretesEnviados,
  expurgarRefreshTokens,
  expurgarResetsSenha,
  expurgarTarefasDoGateway,
} from '../../../src/infra/postgres/expurgo';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';
import { criarUsuarioDeTeste } from '../../support/usuarios';

describe('expurgo da idempotencia', () => {
  test('remove linhas com mais de 30 dias de todas as contas e mantém as recentes', async () => {
    const { pool } = await obterBancoDeTeste();
    const [a, b] = [await criarUsuarioDeTeste(pool), await criarUsuarioDeTeste(pool)];
    // Relógio real: linhas de outros testes são de agora e não podem cair no corte de 30 dias.
    const agora = new Date();
    const hash = 'a'.repeat(64);
    const inserir = (u: number, chave: string, dias: number) =>
      executar(
        pool,
        `INSERT INTO idempotencia (usuario_id, chave, hash_corpo, criado_em)
         VALUES (:u, :c, :h, now() - make_interval(days => :d))`,
        { u, c: chave, h: hash, d: dias },
      );
    // Contagem relativa: outro arquivo pode ter deixado linhas velhas no mesmo banco.
    const velhas = async () => {
      const [l] = await consultar<{ N: number }>(
        pool,
        'SELECT COUNT(*) AS n FROM idempotencia WHERE criado_em < :limite',
        { limite: new Date(agora.getTime() - 30 * 86_400_000) },
      );
      return l?.N ?? 0;
    };
    const antes = await velhas();
    await inserir(a.id, 'velha-a', 31);
    await inserir(b.id, 'velha-b', 31);
    await inserir(a.id, 'recente-a', 29);
    expect(await velhas()).toBe(antes + 2);
    const cx = await pool.connect();
    try {
      expect(await expurgarIdempotencia(cx, agora)).toBe(antes + 2);
      expect(await velhas()).toBe(0);
      expect(await expurgarIdempotencia(cx, agora)).toBe(0);
    } finally {
      cx.release();
    }
    const resto = await consultar<{ CHAVE: string }>(
      pool,
      'SELECT chave FROM idempotencia WHERE usuario_id IN (:a, :b)',
      { a: a.id, b: b.id },
    );
    expect(resto.map((r) => r.CHAVE)).toEqual(['recente-a']);
  });
});

describe('expurgo de sessões, redefinições, convites e auditoria (M-01)', () => {
  const hash64 = () => crypto.randomUUID().replaceAll('-', '').padEnd(64, '0');

  async function comUsuarios() {
    const { pool } = await obterBancoDeTeste();
    const [a, b] = [await criarUsuarioDeTeste(pool), await criarUsuarioDeTeste(pool)];
    return { pool, a, b };
  }
  const restantes = async (
    pool: Awaited<ReturnType<typeof obterBancoDeTeste>>['pool'],
    sql: string,
    p: Record<string, unknown>,
  ) => (await consultar<{ ROTULO: string }>(pool, sql, p)).map((r) => r.ROTULO).sort();

  test('CA-07: refresh só some depois de 7 dias de expirado; sessão ativa fica', async () => {
    const { pool, a, b } = await comUsuarios();
    const inserir = (u: number, rotulo: string, dias: number) =>
      executar(
        pool,
        `INSERT INTO refresh_token (usuario_id, familia_id, token_hash, expira_em, user_agent)
         VALUES (:u, :f, :h, now() + make_interval(days => :d), :r)`,
        { u, f: crypto.randomUUID(), h: hash64(), d: dias, r: rotulo },
      );
    await inserir(a.id, 'vencido-a', -8);
    await inserir(b.id, 'vencido-b', -8);
    await inserir(a.id, 'recente-a', -6);
    await inserir(a.id, 'ativo-a', 10);
    const cx = await pool.connect();
    try {
      expect(await expurgarRefreshTokens(cx, new Date())).toBeGreaterThanOrEqual(2);
    } finally {
      cx.release();
    }
    expect(
      await restantes(pool, 'SELECT user_agent AS rotulo FROM refresh_token WHERE usuario_id IN (:a, :b)', {
        a: a.id,
        b: b.id,
      }),
    ).toEqual(['ativo-a', 'recente-a']);
  });

  test('CA-08: redefinição de senha segue a mesma regra de 7 dias', async () => {
    const { pool, a } = await comUsuarios();
    const hashes = { velho: hash64(), recente: hash64() };
    for (const [h, d] of [
      [hashes.velho, -8],
      [hashes.recente, -6],
    ] as const) {
      await executar(
        pool,
        `INSERT INTO reset_senha_token (usuario_id, token_hash, expira_em)
         VALUES (:u, :h, now() + make_interval(days => :d))`,
        { u: a.id, h, d },
      );
    }
    const cx = await pool.connect();
    try {
      await expurgarResetsSenha(cx, new Date());
    } finally {
      cx.release();
    }
    const sobra = await consultar<{ H: string }>(
      pool,
      'SELECT token_hash AS h FROM reset_senha_token WHERE usuario_id = :u',
      {
        u: a.id,
      },
    );
    expect(sobra.map((r) => r.H.trim())).toEqual([hashes.recente]);
  });

  test('CA-09: só convite nunca aceito e vencido há mais de 30 dias some; aceito e pendente ficam', async () => {
    const { pool, a } = await comUsuarios();
    const inserir = (rotulo: string, dias: number, aceito: boolean) =>
      executar(
        pool,
        `INSERT INTO convite (email, token_hash, expira_em, usado_em, usuario_id)
         VALUES (:e, :h, now() + make_interval(days => :d), CASE WHEN :ac THEN now() END, CASE WHEN :ac THEN :u::integer END)`,
        { e: `${rotulo}-${crypto.randomUUID()}@teste.dev`, h: hash64(), d: dias, ac: aceito, u: a.id },
      );
    await inserir('vencido', -31, false);
    await inserir('recente', -29, false);
    await inserir('pendente', 5, false);
    await inserir('aceito', -400, true);
    const cx = await pool.connect();
    try {
      await expurgarConvitesNaoAceitos(cx, new Date());
    } finally {
      cx.release();
    }
    const sobra = await consultar<{ E: string }>(
      pool,
      "SELECT email AS e FROM convite WHERE email LIKE ANY (ARRAY['vencido-%', 'recente-%', 'pendente-%', 'aceito-%']) AND (usuario_id = :u OR usado_em IS NULL)",
      { u: a.id },
    );
    const rotulos = sobra.map((r) => r.E.split('-')[0]);
    expect(rotulos).not.toContain('vencido');
    expect(rotulos).toEqual(expect.arrayContaining(['recente', 'pendente', 'aceito']));
  });

  test('CA-10: só AUTH_LOGIN_FALHA com mais de 90 dias some; outras ações ficam', async () => {
    const { pool, a } = await comUsuarios();
    const inserir = (acao: string, dias: number) =>
      executar(
        pool,
        `INSERT INTO auditoria (alvo_id, acao, criado_em) VALUES (:u, :a, now() - make_interval(days => :d))`,
        { u: a.id, a: acao, d: dias },
      );
    await inserir(ACOES_AUDITORIA.AUTH_LOGIN_FALHA, 91);
    await inserir(ACOES_AUDITORIA.AUTH_LOGIN_FALHA, 89);
    await inserir(ACOES_AUDITORIA.AUTH_REFRESH_REUSO, 400);
    const cx = await pool.connect();
    try {
      await expurgarAuditoriaLoginFalha(cx, new Date());
    } finally {
      cx.release();
    }
    const sobra = await consultar<{ ACAO: string; DIAS: number }>(
      pool,
      'SELECT acao, round(extract(epoch FROM now() - criado_em) / 86400)::integer AS dias FROM auditoria WHERE alvo_id = :u ORDER BY dias',
      { u: a.id },
    );
    expect(sobra.map((r) => [r.ACAO, r.DIAS])).toEqual([
      [ACOES_AUDITORIA.AUTH_LOGIN_FALHA, 89],
      [ACOES_AUDITORIA.AUTH_REFRESH_REUSO, 400],
    ]);
  });

  test('CA-23: erro_cliente com mais de 30 dias some; o recente fica', async () => {
    const { pool } = await comUsuarios();
    const inserir = (id: string, dias: number) =>
      executar(
        pool,
        `INSERT INTO erro_cliente (id, mensagem, origem, ocorrido_em, criado_em)
         VALUES (:id::uuid, 'x', 'renderizacao', now(), now() - make_interval(days => :d))`,
        { id, d: dias },
      );
    await inserir('00000000-0000-4000-8000-0000000000a1', 31);
    await inserir('00000000-0000-4000-8000-0000000000a2', 29);
    const cx = await pool.connect();
    try {
      expect(await expurgarErrosCliente(cx, new Date())).toBeGreaterThanOrEqual(1);
    } finally {
      cx.release();
    }
    const sobra = await consultar<{ ID: string }>(
      pool,
      "SELECT id::text AS id FROM erro_cliente WHERE id::text LIKE '00000000-0000-4000-8000-0000000000a%'",
      {},
    );
    expect(sobra.map((r) => r.ID)).toEqual(['00000000-0000-4000-8000-0000000000a2']);
  });

  test('T2-O4 CA-M07: envio_email com mais de 90 dias some; o recente fica', async () => {
    const { pool } = await comUsuarios();
    await executar(pool, 'DELETE FROM envio_email', {});
    for (const dias of [91, 89]) {
      await executar(
        pool,
        `INSERT INTO envio_email (tipo, status, tentativas, criado_em)
         VALUES ('CONVITE', 'ENVIADO', 1, now() - make_interval(days => :d))`,
        { d: dias },
      );
    }
    const cx = await pool.connect();
    try {
      expect(await expurgarEnviosDeEmail(cx, new Date())).toBe(1);
    } finally {
      cx.release();
    }
    const restam = await consultar<{ N: number }>(pool, 'SELECT count(*)::int AS n FROM envio_email', {});
    expect(restam[0]?.N).toBe(1);
  });

  test('T2-O7 CA-M01: expurga evento processado, tarefa concluída e aviso antigo; o que está aberto fica', async () => {
    const { pool, a } = await comUsuarios();
    for (const t of ['evento_gateway', 'tarefa_gateway', 'aviso_cobranca']) {
      await executar(pool, `DELETE FROM ${t}`, {});
    }
    await executar(
      pool,
      `INSERT INTO evento_gateway (tipo, recurso_id, status, criado_em) VALUES
         ('payment', 'velho', 'PROCESSADO', now() - interval '91 days'),
         ('payment', 'recente', 'PROCESSADO', now() - interval '89 days'),
         ('payment', 'aberto', 'FALHOU', now() - interval '200 days')`,
      {},
    );
    await executar(
      pool,
      `INSERT INTO tarefa_gateway (tipo, alvo, chave_idempotencia, criado_em, concluida_em) VALUES
         ('REEMBOLSAR', 'velha', gen_random_uuid(), now() - interval '91 days', now() - interval '91 days'),
         ('REEMBOLSAR', 'aberta', gen_random_uuid(), now() - interval '200 days', NULL)`,
      {},
    );
    await executar(
      pool,
      `INSERT INTO aviso_cobranca (usuario_id, tipo, referente_a, criado_em) VALUES
         (:u, 'TESTE_ACABANDO', '2025-01-01', now() - interval '366 days'),
         (:u, 'TESTE_ACABANDO', '2026-01-01', now())`,
      { u: a.id },
    );
    const cx = await pool.connect();
    try {
      expect(await expurgarEventosDoGateway(cx, new Date())).toBe(1);
      expect(await expurgarTarefasDoGateway(cx, new Date())).toBe(1);
      expect(await expurgarAvisosDeCobranca(cx, new Date())).toBe(1);
    } finally {
      cx.release();
    }
    const abertos = await consultar<{ R: string }>(
      pool,
      `SELECT recurso_id AS r FROM evento_gateway UNION ALL SELECT alvo FROM tarefa_gateway ORDER BY 1`,
      {},
    );
    expect(abertos.map((l) => l.R)).toEqual(['aberta', 'aberto', 'recente']);
  });

  test('C-01 CA-10: a cópia do lançamento excluído há mais de 1 dia some; a de 23 h fica', async () => {
    const { pool, a, b } = await comUsuarios();
    for (const [u, id, horas] of [
      [a.id, 1, 25],
      [a.id, 2, 23],
      [b.id, 1, 25],
    ] as const) {
      await executar(
        pool,
        `INSERT INTO lancamento_excluido (usuario_id, lancamento_id, dados, excluido_em)
         VALUES (:u, :l, '{}', now() - make_interval(hours => :h))`,
        { u, l: id, h: horas },
      );
    }
    const cx = await pool.connect();
    try {
      expect(await expurgarLancamentosExcluidos(cx, new Date())).toBeGreaterThanOrEqual(2);
    } finally {
      cx.release();
    }
    const sobra = await consultar(
      pool,
      'SELECT usuario_id, lancamento_id FROM lancamento_excluido WHERE usuario_id IN (:a, :b)',
      { a: a.id, b: b.id },
    );
    expect(sobra).toEqual([{ USUARIO_ID: a.id, LANCAMENTO_ID: 2 }]);
  });

  test('RN-LEM-04: o registro de lembrete com mais de 90 dias some; o de 89 fica', async () => {
    const { pool, a, b } = await comUsuarios();
    for (const [u, id, dias] of [
      [a.id, 1, 91],
      [a.id, 2, 89],
      [b.id, 1, 91],
    ] as const) {
      await executar(
        pool,
        `INSERT INTO lembrete_enviado (usuario_id, tipo, referencia_id, referente_a, criado_em)
         VALUES (:u, 'FATURA', :r, '2026-01-10', now() - make_interval(days => :d))`,
        { u, r: id, d: dias },
      );
    }
    const cx = await pool.connect();
    try {
      expect(await expurgarLembretesEnviados(cx, new Date())).toBeGreaterThanOrEqual(2);
    } finally {
      cx.release();
    }
    const sobra = await consultar(
      pool,
      'SELECT usuario_id, referencia_id FROM lembrete_enviado WHERE usuario_id IN (:a, :b)',
      { a: a.id, b: b.id },
    );
    expect(sobra).toEqual([{ USUARIO_ID: a.id, REFERENCIA_ID: 2 }]);
  });

  test('CA-11: apaga em lotes até esgotar e devolve o total', async () => {
    const { pool, a } = await comUsuarios();
    for (let i = 0; i < 5; i++) {
      await executar(
        pool,
        `INSERT INTO refresh_token (usuario_id, familia_id, token_hash, expira_em)
         VALUES (:u, :f, :h, now() - interval '9 days')`,
        { u: a.id, f: crypto.randomUUID(), h: hash64() },
      );
    }
    const cx = await pool.connect();
    try {
      expect(await expurgarRefreshTokens(cx, new Date(), 2)).toBeGreaterThanOrEqual(5);
    } finally {
      cx.release();
    }
    const [n] = await consultar<{ N: number }>(
      pool,
      'SELECT COUNT(*) AS n FROM refresh_token WHERE usuario_id = :u',
      {
        u: a.id,
      },
    );
    expect(n?.N).toBe(0);
  });
});
