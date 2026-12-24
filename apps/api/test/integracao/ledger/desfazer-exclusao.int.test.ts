import { describe, expect, test } from 'bun:test';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import type { RepositoriosLedger } from '../../../src/modules/ledger/domain/repositorios';
import { criarRepositoriosLedger } from '../../../src/modules/ledger/infra/repositorios-postgres';
import { ok, type Result } from '../../../src/shared-kernel';
import { cadastrosBasicos, inserirLancamentoDireto } from '../../support/lancamentos';
import { consultar, executar, inserir, obterBancoDeTeste } from '../../support/postgres';
import { criarUsuarioDeTeste } from '../../support/usuarios';

/** Lançamento e filhos como estão no banco (texto do PostgreSQL: valor e instantes exatos). */
const RETRATO = `SELECT (to_jsonb(l) - 'conferido' - 'conferido_em' - 'atualizado_em')::text AS l,
    (SELECT jsonb_agg(to_jsonb(d) ORDER BY d.id)::text FROM lancamento_divisao d WHERE d.lancamento_id = l.id) AS d,
    (SELECT to_jsonb(a)::text FROM abastecimento a WHERE a.lancamento_id = l.id) AS a,
    (SELECT jsonb_agg(to_jsonb(e) ORDER BY e.etiqueta_id)::text FROM lancamento_etiqueta e WHERE e.lancamento_id = l.id) AS e
  FROM lancamento l WHERE l.id = :id`;

async function cenarioDoRepositorio() {
  const { pool } = await obterBancoDeTeste();
  const u = await criarUsuarioDeTeste(pool);
  const c = await cadastrosBasicos(pool, u.id);
  /** Uma transação por chamada, como nos casos de uso; `usuarioId` permite agir como outra pessoa. */
  const uow = async <T>(fn: (r: RepositoriosLedger) => Promise<T>, usuarioId = u.id): Promise<T> => {
    const r = await new UnitOfWorkPostgres(pool).executar(async (cx) =>
      ok(await fn(criarRepositoriosLedger(cx, usuarioId))),
    );
    return (r as Extract<Result<T>, { ok: true }>).valor;
  };
  const lancar = (extra: Partial<Parameters<typeof inserirLancamentoDireto>[2]> = {}) =>
    inserirLancamentoDireto(pool, u.id, { meioId: c.contaPropriaId, responsavelId: c.titularId, ...extra });
  const excluir = (id: number) =>
    uow(async (r) => {
      await r.lixeira.guardar(id, new Date());
      await r.lancamentos.excluir(id);
    });
  const restaurar = (id: number) => uow((r) => r.lixeira.restaurar(id));
  const retrato = (id: number) => consultar(pool, RETRATO, { id });
  const etiqueta = (nome: string) =>
    inserir(pool, 'INSERT INTO etiqueta (usuario_id, nome, nome_normalizado) VALUES (:u, :n, :n)', {
      u: u.id,
      n: nome,
    });
  const etiquetar = (lancamentoId: number, ids: number[]) =>
    uow((r) => r.etiquetas.substituir(lancamentoId, ids));
  const copias = async (id: number) =>
    (
      await consultar(
        pool,
        'SELECT 1 AS n FROM lancamento_excluido WHERE usuario_id = :u AND lancamento_id = :id',
        { u: u.id, id },
      )
    ).length;
  const indisponivel = async (id: number) => {
    const r = await restaurar(id);
    expect(r.ok ? 'restaurou' : r.erro.code).toBe('RESTAURACAO_INDISPONIVEL');
    expect(await retrato(id)).toEqual([]);
    // Nada pela metade: a cópia continua e nenhum filho ficou solto.
    expect(await copias(id)).toBe(1);
  };
  return { pool, u, c, uow, lancar, excluir, restaurar, retrato, etiqueta, etiquetar, copias, indisponivel };
}

describe('C-01: guardar e restaurar no repositório (RN-LAN-14 a RN-LAN-16)', () => {
  test('C-01 CA-01: com divisão, abastecimento e etiquetas volta idêntico, com o mesmo id, e a cópia some', async () => {
    const m = await cenarioDoRepositorio();
    const outro = await inserir(m.pool, "INSERT INTO responsavel (usuario_id, nome) VALUES (:u, 'Mãe')", {
      u: m.u.id,
    });
    const veiculo = await inserir(m.pool, "INSERT INTO veiculo (usuario_id, nome) VALUES (:u, 'Civic')", {
      u: m.u.id,
    });
    const id = await m.lancar({ valor: 1001, categoriaId: m.c.mercadoId });
    await m.uow(async (r) => {
      await r.divisoes.substituir(id, [
        { responsavelId: outro, valor: 501 },
        { responsavelId: m.c.titularId, valor: 500 },
      ]);
      await r.abastecimentos.gravar(id, {
        veiculoId: veiculo,
        odometroKm: 45000,
        precoLitroMilesimos: 5899,
        litrosMl: 33904,
        combustivel: 'GASOLINA',
        tanqueCheio: true,
      });
    });
    await m.etiquetar(id, [await m.etiqueta('viagem'), await m.etiqueta('obra')]);
    const antes = await m.retrato(id);
    expect(antes[0]).toMatchObject({ D: expect.any(String), A: expect.any(String), E: expect.any(String) });

    await m.excluir(id);
    expect(await m.retrato(id)).toEqual([]);
    expect((await m.restaurar(id)).ok).toBe(true);

    expect(await m.retrato(id)).toEqual(antes);
    expect(await m.copias(id)).toBe(0);
  });

  test('C-01 CA-01: valor máximo e texto com aspas, barra e emoji voltam idênticos', async () => {
    const m = await cenarioDoRepositorio();
    const id = await m.lancar({ valor: 99_999_999_999, estabelecimento: `Bar "do Zé" \\ d'água 🍻 {}` });
    await executar(m.pool, 'UPDATE lancamento SET observacao = :o WHERE id = :id', {
      o: 'linha 1\n"2" 🎉',
      id,
    });
    const antes = await m.retrato(id);
    expect(String((antes[0] as { L: string }).L)).toContain('999999999.99');
    await m.excluir(id);
    expect((await m.restaurar(id)).ok).toBe(true);
    expect(await m.retrato(id)).toEqual(antes);
  });

  test('C-01 CA-02: o conferido volta não conferido', async () => {
    const m = await cenarioDoRepositorio();
    const id = await m.lancar({ conferido: true });
    await executar(m.pool, 'UPDATE lancamento SET conferido_em = now() WHERE id = :id', { id });
    await m.excluir(id);
    expect((await m.restaurar(id)).ok).toBe(true);
    expect(
      await consultar(m.pool, 'SELECT conferido, conferido_em FROM lancamento WHERE id = :id', { id }),
    ).toEqual([{ CONFERIDO: 0, CONFERIDO_EM: null }]);
  });

  test('C-01 CA-01: excluir, restaurar e excluir de novo; guardar duas vezes substitui a cópia', async () => {
    const m = await cenarioDoRepositorio();
    const id = await m.lancar({ estabelecimento: 'Primeiro' });
    await m.excluir(id);
    await m.restaurar(id);
    await m.uow((r) => r.lixeira.guardar(id, new Date('2026-12-01T00:00:00Z')));
    await executar(m.pool, "UPDATE lancamento SET estabelecimento = 'Segundo' WHERE id = :id", { id });
    const depois = await m.retrato(id);
    await m.excluir(id);
    expect(await m.copias(id)).toBe(1);
    expect((await m.uow((r) => r.lixeira.excluidoEm(id)))?.getTime()).toBeGreaterThan(
      Date.parse('2026-12-01T00:00:00Z'),
    );
    expect((await m.restaurar(id)).ok).toBe(true);
    expect(await m.retrato(id)).toEqual(depois);
  });

  test('C-01 CA-05: cartão excluído depois → RESTAURACAO_INDISPONIVEL e nada gravado', async () => {
    const m = await cenarioDoRepositorio();
    const id = await m.lancar({ meioId: m.c.creditoId });
    await m.excluir(id);
    await executar(m.pool, 'DELETE FROM meio_pagamento WHERE id = :id', { id: m.c.creditoId });
    await m.indisponivel(id);
  });

  test('C-01 CA-05: responsável da divisão excluído depois → nada pela metade', async () => {
    const m = await cenarioDoRepositorio();
    const outro = await inserir(m.pool, "INSERT INTO responsavel (usuario_id, nome) VALUES (:u, 'Mãe')", {
      u: m.u.id,
    });
    const id = await m.lancar({ valor: 1000 });
    await m.uow((r) =>
      r.divisoes.substituir(id, [
        { responsavelId: outro, valor: 400 },
        { responsavelId: m.c.titularId, valor: 600 },
      ]),
    );
    await m.excluir(id);
    await executar(m.pool, 'DELETE FROM responsavel WHERE id = :id', { id: outro });
    await m.indisponivel(id);
  });

  test('C-01 CA-05: fixo gerado de novo na competência → RESTAURACAO_INDISPONIVEL', async () => {
    const m = await cenarioDoRepositorio();
    const fixo = await inserir(
      m.pool,
      `INSERT INTO recorrencia (usuario_id, descricao, estabelecimento, tipo, valor_padrao, dia_mes,
         meio_pagamento_id, responsavel_id, inicio_competencia)
       VALUES (:u, 'Net', 'Net', 'DESPESA', 99.9, 10, :m, :r, '2026-12-01')`,
      { u: m.u.id, m: m.c.contaPropriaId, r: m.c.titularId },
    );
    const id = await m.lancar();
    const novo = await m.lancar();
    const ligar = (l: number) =>
      executar(m.pool, 'UPDATE lancamento SET recorrencia_id = :f WHERE id = :l', { f: fixo, l });
    await ligar(id);
    await m.excluir(id);
    await ligar(novo);
    await m.indisponivel(id);
  });

  test('C-01 CA-05: parcela de compra cancelada depois não volta; cancelada antes da exclusão, volta', async () => {
    const m = await cenarioDoRepositorio();
    const compra = await inserir(
      m.pool,
      `INSERT INTO parcelamento (usuario_id, descricao, estabelecimento, valor_parcela, total_parcelas,
         data_compra, primeira_competencia, meio_pagamento_id, responsavel_id)
       VALUES (:u, 'TV', 'TV', 10, 3, '2026-12-01', '2026-12-01', :m, :r)`,
      { u: m.u.id, m: m.c.contaPropriaId, r: m.c.titularId },
    );
    const parcela = async (n: number) => {
      const id = await m.lancar();
      await executar(
        m.pool,
        'UPDATE lancamento SET parcelamento_id = :p, parcela_numero = :n WHERE id = :id',
        { p: compra, n, id },
      );
      return id;
    };
    const futura = await parcela(3);
    const passada = await parcela(1);
    await m.excluir(futura);
    await executar(m.pool, 'UPDATE parcelamento SET cancelado_em = now() WHERE id = :p', { p: compra });
    await m.indisponivel(futura);
    await m.excluir(passada);
    expect((await m.restaurar(passada)).ok).toBe(true);
  });

  test('C-01 CA-07: a etiqueta excluída no intervalo não volta; as outras voltam', async () => {
    const m = await cenarioDoRepositorio();
    const [some, fica] = [await m.etiqueta('some'), await m.etiqueta('fica')];
    const id = await m.lancar();
    await m.etiquetar(id, [some, fica]);
    await m.excluir(id);
    await executar(m.pool, 'DELETE FROM etiqueta WHERE id = :id', { id: some });
    expect((await m.restaurar(id)).ok).toBe(true);
    expect(
      await consultar(m.pool, 'SELECT etiqueta_id FROM lancamento_etiqueta WHERE lancamento_id = :id', {
        id,
      }),
    ).toEqual([{ ETIQUETA_ID: fica }]);
  });

  test('C-01 CA-03 (RN-ISO-01): outra pessoa não guarda, não vê nem restaura', async () => {
    const m = await cenarioDoRepositorio();
    const intruso = (await criarUsuarioDeTeste(m.pool)).id;
    const id = await m.lancar();
    await m.uow((r) => r.lixeira.guardar(id, new Date()), intruso);
    expect(
      await consultar(m.pool, 'SELECT 1 AS n FROM lancamento_excluido WHERE lancamento_id = :id', { id }),
    ).toEqual([]);
    await m.excluir(id);
    expect(await m.uow((r) => r.lixeira.excluidoEm(id), intruso)).toBeNull();
    await m.uow((r) => r.lixeira.restaurar(id), intruso);
    expect(await m.retrato(id)).toEqual([]);
    expect(await m.copias(id)).toBe(1);
  });
});
