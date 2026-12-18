import { describe, expect, test } from 'bun:test';
import type { OnboardingFinanceiro } from '../../../src/application/onboarding';
import type { Conexao } from '../../../src/infra/postgres/conexao';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { AceitarConvite } from '../../../src/modules/identity/application/aceitar-convite';
import { CriarConvite } from '../../../src/modules/identity/application/criar-convite';
import { CriarPrimeiroAdmin } from '../../../src/modules/identity/application/criar-primeiro-admin';
import { garantirOnboarding } from '../../../src/modules/registry/application/garantir-onboarding';
import { executarGarantirOnboarding } from '../../../src/modules/registry/cli/garantir-onboarding';
import { criarRepositoriosRegistry } from '../../../src/modules/registry/infra/repositorios-postgres';
import { casoDeUso, ctxAnonimo, ctxDe, MailFalso, montarDepsDeTeste } from '../../support/identity';
import { consultar, obterBancoDeTeste } from '../../support/postgres';
import { relogioAjustavel } from '../../support/relogio';
import { criarUsuarioDeTeste } from '../../support/usuarios';

const SENHA = 'senha-valida-123';

async function contagens(pool: Awaited<ReturnType<typeof obterBancoDeTeste>>['pool'], id: number) {
  const n = async (t: string) =>
    (await consultar<{ N: number }>(pool, `SELECT COUNT(*) AS n FROM ${t} WHERE usuario_id = :id`, { id }))[0]
      ?.N;
  return { resp: await n('responsavel'), meio: await n('meio_pagamento'), cat: await n('categoria') };
}

describe('Onboarding financeiro (RF-CAD-05)', () => {
  test('HU-04 #3: aceitar convite cria titular, conta própria e 12 categorias', async () => {
    const { pool } = await obterBancoDeTeste();
    const deps = montarDepsDeTeste(pool, relogioAjustavel('2026-12-07T12:00:00Z'), { mail: new MailFalso() });
    const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
    const email = `n-${crypto.randomUUID().slice(0, 8)}@teste.dev`;
    const convite = await casoDeUso(CriarConvite, pool, deps).rodar(
      { email, papel: 'USER', validadeDias: 7 },
      ctxDe(admin),
    );
    if (!convite.ok) throw convite.erro;
    const token = new URL(convite.valor.link).pathname.split('/').pop() ?? '';
    const r = await casoDeUso(AceitarConvite, pool, deps).rodar(
      { token, nome: ' Nova ', senha: SENHA, userAgent: null },
      ctxAnonimo(),
    );
    if (!r.ok) throw r.erro;
    const id = r.valor.usuario.id;

    const [resp] = await consultar<{ NOME: string; TITULAR: number; ATIVO: number }>(
      pool,
      'SELECT nome, titular, ativo FROM responsavel WHERE usuario_id = :id',
      { id },
    );
    expect(resp).toEqual({ NOME: 'Nova', TITULAR: 1, ATIVO: 1 });
    const meios = await consultar<{ NOME: string; TIPO: string }>(
      pool,
      'SELECT nome, tipo FROM meio_pagamento WHERE usuario_id = :id',
      { id },
    );
    expect(meios).toEqual([{ NOME: 'Conta própria (Pix/débito)', TIPO: 'DEBITO' }]);
    const cats = await consultar<{ NOME: string; GRUPO_ORCAMENTO: string }>(
      pool,
      'SELECT nome, grupo_orcamento FROM categoria WHERE usuario_id = :id',
      { id },
    );
    expect(cats).toHaveLength(12);
    const grupo = (n: string) => cats.find((c) => c.NOME === n)?.GRUPO_ORCAMENTO;
    expect(grupo('Mercado')).toBe('NECESSIDADES');
    expect(grupo('Lazer')).toBe('DESEJOS');
    expect(grupo('Dívidas')).toBe('POUPANCA_DIVIDAS');
  });

  test('RNF-20: onboarding que lança desfaz o aceite inteiro', async () => {
    const { pool } = await obterBancoDeTeste();
    const falso: OnboardingFinanceiro<Conexao> = {
      garantir: async () => {
        throw new Error('falha simulada');
      },
    };
    const deps = { ...montarDepsDeTeste(pool, relogioAjustavel('2026-12-07T12:00:00Z')), onboarding: falso };
    const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
    const email = `r-${crypto.randomUUID().slice(0, 8)}@teste.dev`;
    const convite = await casoDeUso(CriarConvite, pool, deps).rodar(
      { email, papel: 'USER', validadeDias: 7 },
      ctxDe(admin),
    );
    if (!convite.ok) throw convite.erro;
    const token = new URL(convite.valor.link).pathname.split('/').pop() ?? '';
    await expect(
      casoDeUso(AceitarConvite, pool, deps).rodar(
        { token, nome: 'Nova', senha: SENHA, userAgent: null },
        ctxAnonimo(),
      ),
    ).rejects.toThrow('falha simulada');
    expect(await consultar(pool, 'SELECT 1 FROM usuario WHERE email = :e', { e: email })).toHaveLength(0);
    const [c] = await consultar<{ USADO_EM: Date | null; USUARIO_ID: number | null }>(
      pool,
      'SELECT usado_em, usuario_id FROM convite WHERE id = :id',
      { id: convite.valor.convite.id },
    );
    expect(c).toEqual({ USADO_EM: null, USUARIO_ID: null });
  });

  test('CriarPrimeiroAdmin cria titular e conta própria', async () => {
    const { pool } = await obterBancoDeTeste();
    const deps = montarDepsDeTeste(pool, relogioAjustavel('2026-12-07T12:00:00Z'));
    const email = `a-${crypto.randomUUID().slice(0, 8)}@teste.dev`;
    const r = await casoDeUso(CriarPrimeiroAdmin, pool, deps).rodar(
      { email, nome: 'Chefe', senha: SENHA, forcar: true },
      ctxAnonimo(),
    );
    if (!r.ok) throw r.erro;
    const id = (r.valor as { usuarioId: number }).usuarioId;
    expect(await contagens(pool, id)).toEqual({ resp: 1, meio: 1, cat: 12 });
    const [resp] = await consultar<{ TITULAR: number }>(
      pool,
      'SELECT titular FROM responsavel WHERE usuario_id = :id',
      { id },
    );
    expect(resp?.TITULAR).toBe(1);
  });

  test('RNF-20: CriarPrimeiroAdmin com onboarding que lança não deixa usuário criado', async () => {
    const { pool } = await obterBancoDeTeste();
    const falso: OnboardingFinanceiro<Conexao> = {
      garantir: async () => {
        throw new Error('falha simulada');
      },
    };
    const deps = { ...montarDepsDeTeste(pool, relogioAjustavel('2026-12-07T12:00:00Z')), onboarding: falso };
    const email = `ra-${crypto.randomUUID().slice(0, 8)}@teste.dev`;
    await expect(
      casoDeUso(CriarPrimeiroAdmin, pool, deps).rodar(
        { email, nome: 'Chefe', senha: SENHA, forcar: true },
        ctxAnonimo(),
      ),
    ).rejects.toThrow('falha simulada');
    expect(await consultar(pool, 'SELECT 1 FROM usuario WHERE email = :e', { e: email })).toHaveLength(0);
  });

  test('garantirOnboarding é idempotente', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    const uow = new UnitOfWorkPostgres(pool);
    const rodar = async () => {
      let criado = false;
      const r = await uow.executar(async (cx) => {
        criado = (await garantirOnboarding(criarRepositoriosRegistry(cx, u.id), u.nome)).criado;
        return { ok: true as const, valor: undefined };
      });
      expect(r.ok).toBe(true);
      return criado;
    };
    expect(await rodar()).toBe(true);
    expect(await rodar()).toBe(false);
    expect(await contagens(pool, u.id)).toEqual({ resp: 1, meio: 1, cat: 12 });
  });

  test('CLI onboarding:garantir faz backfill sem duplicar', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    expect(await contagens(pool, u.id)).toEqual({ resp: 0, meio: 0, cat: 0 });
    const saida: string[] = [];
    expect(await executarGarantirOnboarding({ pool, saida: (l) => void saida.push(l) })).toBe(0);
    expect(saida.join('\n')).toMatch(
      /Onboarding concluído: \d+ usuário\(s\) atualizado\(s\), \d+ já estavam prontos\./,
    );
    expect(await contagens(pool, u.id)).toEqual({ resp: 1, meio: 1, cat: 12 });
    const saida2: string[] = [];
    expect(await executarGarantirOnboarding({ pool, saida: (l) => void saida2.push(l) })).toBe(0);
    expect(saida2.join('\n')).toContain('0 usuário(s) atualizado(s)');
    expect(await contagens(pool, u.id)).toEqual({ resp: 1, meio: 1, cat: 12 });
  });

  test('backfill com cadastros manuais promove o responsável e não duplica meio nem categoria', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool, { nome: 'Nova' });
    const uow = new UnitOfWorkPostgres(pool);
    const r = await uow.executar(async (cx) => {
      const repos = criarRepositoriosRegistry(cx, u.id);
      const manual = await repos.responsaveis.criar({ nome: 'nova', titular: false });
      await repos.meios.criar({
        nome: 'conta própria (pix/débito)',
        tipo: 'DEBITO',
        diaFechamento: null,
        diaVencimento: null,
        emissor: null,
      });
      await repos.categorias.criar({ nome: 'mercado', grupoOrcamento: 'NECESSIDADES', combustivel: false });
      const g = await garantirOnboarding(repos, 'Nova');
      return { ok: true as const, valor: { manual, g } };
    });
    if (!r.ok) throw new Error('uow');
    expect(r.valor.g.criado).toBe(true);
    const resp = await consultar<{ ID: number; TITULAR: number; ATIVO: number }>(
      pool,
      'SELECT id, titular, ativo FROM responsavel WHERE usuario_id = :id',
      { id: u.id },
    );
    expect(resp).toHaveLength(1);
    expect(resp[0]).toMatchObject({ TITULAR: 1, ATIVO: 1 });
    if (!r.valor.manual.ok) throw r.valor.manual.erro;
    expect(resp[0]?.ID).toBe(r.valor.manual.valor);
    expect(await contagens(pool, u.id)).toEqual({ resp: 1, meio: 1, cat: 12 });
  });
});
