import { describe, expect, test } from 'bun:test';
import { UnitOfWorkOracle } from '../../../src/infra/oracle/unit-of-work';
import { AlterarAtivoCategoria } from '../../../src/modules/registry/application/alterar-ativo-categoria';
import { AtualizarMeio } from '../../../src/modules/registry/application/atualizar-meio';
import { ExcluirResponsavel } from '../../../src/modules/registry/application/excluir-responsavel';
import type { Categoria } from '../../../src/modules/registry/domain/categoria';
import type { MeioPagamento } from '../../../src/modules/registry/domain/meio-pagamento';
import type { Responsavel } from '../../../src/modules/registry/domain/responsavel';
import { OnboardingOracle } from '../../../src/modules/registry/infra/onboarding-oracle';
import { criarRepositoriosRegistry } from '../../../src/modules/registry/infra/repositorios-oracle';
import { ok } from '../../../src/shared-kernel';
import { obterOracleDeTeste } from '../../support/oracle';
import { criarDoisUsuarios, type UsuarioDeTeste } from '../../support/usuarios';

const ctxDe = (u: UsuarioDeTeste) => ({ usuarioId: u.id, papel: u.papel, requestId: 'teste' });

describe('Casos de uso do registry: isolamento (RN-ISO-03)', () => {
  test('recurso de outro usuário responde 404 e nada muda', async () => {
    const { pool } = await obterOracleDeTeste();
    const uow = new UnitOfWorkOracle(pool);
    const { a, b } = await criarDoisUsuarios(pool);
    for (const u of [a, b]) {
      await uow.executar(async (cx) => ok(await new OnboardingOracle().garantir(cx, u.id, u.nome)));
    }
    const deps = { repos: criarRepositoriosRegistry };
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
