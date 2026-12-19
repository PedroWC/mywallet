import { describe, expect, test } from 'bun:test';
import type { Pool } from '../../../src/infra/postgres/pool';
import { ConsultarPainelAdmin } from '../../../src/modules/identity/application/consultar-painel-admin';
import type { Result } from '../../../src/shared-kernel';
import { casoDeUso, ctxDe, montarDepsDeTeste } from '../../support/identity';
import { consultar, obterBancoDeTeste } from '../../support/postgres';
import { relogioAjustavel } from '../../support/relogio';
import { criarUsuarioDeTeste } from '../../support/usuarios';

// 9c: painel operacional do administrador (RN-USR-08, D-04): só agregados, sem dado financeiro.
const valor = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`falha inesperada: ${r.erro.code}`);
  return r.valor;
};

async function montar() {
  const { pool } = await obterBancoDeTeste();
  const relogio = relogioAjustavel('2026-12-07T12:00:00Z');
  const deps = montarDepsDeTeste(pool, relogio, {});
  const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
  const usuario = await criarUsuarioDeTeste(pool);
  return { pool, admin, usuario, ctxAdmin: ctxDe(admin), caso: casoDeUso(ConsultarPainelAdmin, pool, deps) };
}

const erro = (pool: Pool, mensagem: string, quando: string, rota = '/lancamentos') =>
  consultar(
    pool,
    `INSERT INTO erro_cliente (id, mensagem, origem, rota, ocorrido_em, criado_em)
     VALUES (gen_random_uuid(), :m, 'excecao', :r, :q::timestamptz, :q::timestamptz)`,
    { m: mensagem, r: rota, q: quando },
  );

describe('ConsultarPainelAdmin (9c)', () => {
  test('CA-09: USER não consulta o painel (403)', async () => {
    const m = await montar();
    const r = await m.caso.rodar({ dia: null }, ctxDe(m.usuario));
    expect(r.ok ? null : r.erro.code).toBe('ACESSO_NEGADO');
  });

  test('erros do cliente: série de 30 dias, agrupados por mensagem, e filtro por dia', async () => {
    const m = await montar();
    const msg = `Falha ${crypto.randomUUID().slice(0, 8)}`;
    await erro(m.pool, msg, '2026-12-07T10:00:00Z');
    await erro(m.pool, msg, '2026-12-07T11:00:00Z');
    await erro(m.pool, msg, '2026-12-03T11:00:00Z');
    const p = valor(await m.caso.rodar({ dia: null }, m.ctxAdmin));
    expect(p.erros).toHaveLength(30);
    expect(p.erros.at(-1)?.dia).toBe('2026-12-07');
    expect(p.erros.find((d) => d.dia === '2026-12-03')?.total).toBeGreaterThanOrEqual(1);
    expect(p.grupos.find((g) => g.mensagem === msg)?.total).toBe(3);
    const doDia = valor(await m.caso.rodar({ dia: '2026-12-03' }, m.ctxAdmin));
    expect(doDia.grupos.find((g) => g.mensagem === msg)?.total).toBe(1);
  });

  test('importações por dia (concluídas e falhas) só em contagem, sem nome de arquivo', async () => {
    const m = await montar();
    await consultar(
      m.pool,
      `INSERT INTO importacao (usuario_id, arquivo_nome, hash_arquivo, status, criado_em)
       VALUES (:u, 'minha-fatura.xlsx', :h1, 'FALHA', '2026-12-06T12:00:00Z'),
              (:u, 'outra.xlsx', :h2, 'CONCLUIDA', '2026-12-06T13:00:00Z')`,
      { u: m.usuario.id, h1: 'a'.repeat(64), h2: 'b'.repeat(64) },
    );
    const p = valor(await m.caso.rodar({ dia: null }, m.ctxAdmin));
    const dia = p.importacoes.find((d) => d.dia === '2026-12-06');
    expect(dia?.falhas).toBeGreaterThanOrEqual(1);
    expect(dia?.concluidas).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify(p)).not.toContain('minha-fatura');
    expect(p.atencao.some((a) => a.codigo === 'IMPORTACOES_FALHAS_7D')).toBe(true);
  });

  test('usuários e convites contados; convite expirado pede atenção', async () => {
    const m = await montar();
    await consultar(
      m.pool,
      `INSERT INTO convite (email, token_hash, expira_em) VALUES (:e, :h, '2026-12-01T00:00:00Z')`,
      {
        e: `exp-${crypto.randomUUID().slice(0, 6)}@teste.dev`,
        h: crypto.randomUUID().replaceAll('-', '').padEnd(64, '0'),
      },
    );
    const p = valor(await m.caso.rodar({ dia: null }, m.ctxAdmin));
    expect(p.usuarios.ativos).toBeGreaterThanOrEqual(2);
    expect(p.usuarios.administradores).toBeGreaterThanOrEqual(1);
    expect(p.convites.expirados).toBeGreaterThanOrEqual(1);
    expect(p.atencao.some((a) => a.codigo === 'CONVITES_EXPIRADOS')).toBe(true);
  });

  test('dia inválido é recusado', async () => {
    const m = await montar();
    const r = await m.caso.rodar({ dia: '07/12/2026' }, m.ctxAdmin);
    expect(r.ok ? null : r.erro.code).toBe('DIA_INVALIDO');
  });
});
