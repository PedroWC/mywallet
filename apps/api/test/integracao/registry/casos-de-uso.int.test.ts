import { describe, expect, test } from 'bun:test';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { AlterarAtivoCategoria } from '../../../src/modules/registry/application/alterar-ativo-categoria';
import { AtualizarMeio } from '../../../src/modules/registry/application/atualizar-meio';
import { AtualizarPreferencias } from '../../../src/modules/registry/application/atualizar-preferencias';
import { ExcluirResponsavel } from '../../../src/modules/registry/application/excluir-responsavel';
import type { Categoria } from '../../../src/modules/registry/domain/categoria';
import type { MeioPagamento } from '../../../src/modules/registry/domain/meio-pagamento';
import type { Responsavel } from '../../../src/modules/registry/domain/responsavel';
import { OnboardingPostgres } from '../../../src/modules/registry/infra/onboarding-postgres';
import { criarRepositoriosRegistry } from '../../../src/modules/registry/infra/repositorios-postgres';
import { ok } from '../../../src/shared-kernel';
import { guardaDeTeste } from '../../support/guarda';
import { executar, obterBancoDeTeste } from '../../support/postgres';
import { criarDoisUsuarios, type UsuarioDeTeste } from '../../support/usuarios';

const ctxDe = (u: UsuarioDeTeste) => ({ usuarioId: u.id, papel: u.papel, requestId: 'teste' });

describe('Casos de uso do registry: isolamento (RN-ISO-03)', () => {
  test('recurso de outro usuário responde 404 e nada muda', async () => {
    const { pool } = await obterBancoDeTeste();
    const uow = new UnitOfWorkPostgres(pool);
    const { a, b } = await criarDoisUsuarios(pool);
    for (const u of [a, b]) {
      await uow.executar(async (cx) => ok(await new OnboardingPostgres().garantir(cx, u.id, u.nome)));
    }
    const deps = { repos: criarRepositoriosRegistry, guarda: guardaDeTeste };
    const doB = await uow.executar(async (cx) => {
      const r = criarRepositoriosRegistry(cx, b.id);
      return ok({
        meio: (await r.meios.listar({ incluirInativos: true }))[0] as MeioPagamento,
        cat: (await r.categorias.listar({ incluirInativos: true }))[0] as Categoria,
        resp: (await r.responsaveis.listar({ incluirInativos: true }))[0] as Responsavel,
      });
    });
    if (!doB.ok) throw doB.erro;
    const { meio, cat, resp } = doB.valor;

    const r1 = await new AtualizarMeio(uow, deps).rodar(
      {
        id: meio.id,
        dados: { nome: 'Invadido', tipo: 'PIX', diaFechamento: null, diaVencimento: null, emissor: null },
      },
      ctxDe(a),
    );
    const r2 = await new AlterarAtivoCategoria(uow, deps).rodar({ id: cat.id, ativo: false }, ctxDe(a));
    const r3 = await new ExcluirResponsavel(uow, deps).rodar({ id: resp.id }, ctxDe(a));
    for (const r of [r1, r2, r3]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.erro.tipo).toBe('NAO_ENCONTRADO');
    }
    const depois = await uow.executar(async (cx) => {
      const r = criarRepositoriosRegistry(cx, b.id);
      return ok({
        meio: await r.meios.buscar(meio.id),
        cat: await r.categorias.buscar(cat.id),
        resp: await r.responsaveis.buscar(resp.id),
      });
    });
    if (!depois.ok) throw depois.erro;
    expect(depois.valor.meio?.nome).toBe(meio.nome);
    expect(depois.valor.cat?.ativo).toBe(true);
    expect(depois.valor.resp).not.toBeNull();
  });
});

describe('Preferências e migração 005', () => {
  test('RN-ORC-03: caso de uso recusa soma diferente de 100 com PERCENTUAIS_INVALIDOS', async () => {
    const { pool } = await obterBancoDeTeste();
    const uow = new UnitOfWorkPostgres(pool);
    const { a } = await criarDoisUsuarios(pool);
    await uow.executar(async (cx) => ok(await new OnboardingPostgres().garantir(cx, a.id, a.nome)));
    const deps = { repos: criarRepositoriosRegistry, guarda: guardaDeTeste };
    const base = {
      toleranciaDias: 2,
      fuso: 'America/Campo_Grande',
      modoOrcamento: true,
      incluirTerceirosNoSaldo: false,
      usarLlm: false,
    };
    const r = await new AtualizarPreferencias(uow, deps).rodar(
      { preferencias: { ...base, pctNecessidades: 50, pctDesejos: 30, pctPoupanca: 30 } },
      ctxDe(a),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erro.code).toBe('PERCENTUAIS_INVALIDOS');
      expect(r.erro.detalhes?.erros).toEqual([
        { campo: 'pctNecessidades', mensagem: 'Os percentuais precisam somar 100.' },
      ]);
    }
    // Ausentes mantêm o gravado.
    const ok1 = await new AtualizarPreferencias(uow, deps).rodar(
      { preferencias: { ...base, pctNecessidades: 60, pctDesejos: 30, pctPoupanca: 10 } },
      ctxDe(a),
    );
    expect(ok1.ok).toBe(true);
    const ok2 = await new AtualizarPreferencias(uow, deps).rodar({ preferencias: base }, ctxDe(a));
    expect(ok2.ok && [ok2.valor.pctNecessidades, ok2.valor.pctDesejos, ok2.valor.pctPoupanca]).toEqual([
      60, 30, 10,
    ]);
  });

  test('HU-17 #6 / RN-ORC-07: desligar e religar modoOrcamento não altera grupoOrcamento', async () => {
    const { pool } = await obterBancoDeTeste();
    const uow = new UnitOfWorkPostgres(pool);
    const { a } = await criarDoisUsuarios(pool);
    await uow.executar(async (cx) => ok(await new OnboardingPostgres().garantir(cx, a.id, a.nome)));
    const deps = { repos: criarRepositoriosRegistry, guarda: guardaDeTeste };
    const grupos = () =>
      uow.executar(async (cx) =>
        ok(
          (await criarRepositoriosRegistry(cx, a.id).categorias.listar({ incluirInativos: true })).map(
            (c) => [c.id, c.grupoOrcamento] as const,
          ),
        ),
      );
    const antes = await grupos();
    const base = {
      toleranciaDias: 2,
      fuso: 'America/Campo_Grande',
      incluirTerceirosNoSaldo: false,
      usarLlm: false,
    };
    for (const modoOrcamento of [true, false, true]) {
      const r = await new AtualizarPreferencias(uow, deps).rodar(
        { preferencias: { ...base, modoOrcamento } },
        ctxDe(a),
      );
      expect(r.ok).toBe(true);
    }
    expect(await grupos()).toEqual(antes);
  });

  test('descrição de 120 caracteres acentuados cabe em recorrencia', async () => {
    const { pool } = await obterBancoDeTeste();
    const uow = new UnitOfWorkPostgres(pool);
    const { a } = await criarDoisUsuarios(pool);
    await uow.executar(async (cx) => ok(await new OnboardingPostgres().garantir(cx, a.id, a.nome)));
    await uow.executar(async (cx) => {
      const r = criarRepositoriosRegistry(cx, a.id);
      const meio = (await r.meios.listar({ incluirInativos: true }))[0];
      const resp = (await r.responsaveis.listar({ incluirInativos: true }))[0];
      await executar(
        cx,
        `INSERT INTO recorrencia (usuario_id, descricao, estabelecimento, valor_padrao, dia_mes,
           meio_pagamento_id, responsavel_id, inicio_competencia)
         VALUES (:u, :d, :e, 10, 5, :m, :r, DATE '2026-01-01')`,
        { u: a.id, d: 'á'.repeat(120), e: 'é'.repeat(200), m: meio?.id, r: resp?.id },
      );
      return ok(undefined);
    });
  });
});
