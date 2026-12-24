import { describe, expect, test } from 'bun:test';
import type { ConferenciaDto, LancamentoDto } from '@extrato/shared';
import type { Conexao } from '../../../src/infra/postgres/conexao';
import { GuardaDeCotaPostgres } from '../../../src/infra/postgres/guarda-de-cota-postgres';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { ExcluirLancamento } from '../../../src/modules/ledger/application/excluir-lancamento';
import {
  FaturaFechadaSempreAberta,
  SemVinculoFatura,
} from '../../../src/modules/ledger/application/fatura-gateways';
import type { RepositoriosLedger } from '../../../src/modules/ledger/domain/repositorios';
import { criarRepositoriosLedger } from '../../../src/modules/ledger/infra/repositorios-postgres';
import { ok, type Result } from '../../../src/shared-kernel';
import { formularioDaFatura, pdfDeFatura } from '../../support/fatura';
import { ctxDe } from '../../support/identity';
import { corpoDoProblema } from '../../support/isolamento';
import { cadastrosBasicos, inserirLancamentoDireto } from '../../support/lancamentos';
import { montarLedger } from '../../support/ledger-http';
import { atribuirPlano } from '../../support/planos';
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
  const excluir = (id: number, agora = new Date()) =>
    uow(async (r) => {
      await r.lixeira.guardar(id, agora);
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
    // Instantes explícitos: o relógio do banco de teste pode diferir do daqui por milissegundos.
    const cancelada = Date.now();
    await m.excluir(futura, new Date(cancelada - 1000));
    await executar(m.pool, 'UPDATE parcelamento SET cancelado_em = :em WHERE id = :p', {
      p: compra,
      em: new Date(cancelada),
    });
    await m.indisponivel(futura);
    await m.excluir(passada, new Date(cancelada + 1000));
    expect((await m.restaurar(passada)).ok).toBe(true);
  });

  test('C-01 CA-05: parcela de compra editada depois da exclusão não volta com os valores antigos', async () => {
    const m = await cenarioDoRepositorio();
    const compra = await inserir(
      m.pool,
      `INSERT INTO parcelamento (usuario_id, descricao, estabelecimento, valor_parcela, total_parcelas,
         data_compra, primeira_competencia, meio_pagamento_id, responsavel_id)
       VALUES (:u, 'TV', 'TV', 100, 3, '2026-12-01', '2026-12-01', :m, :r)`,
      { u: m.u.id, m: m.c.contaPropriaId, r: m.c.titularId },
    );
    // O valor da parcela já era diferente do da compra: editar só uma parcela é permitido e não impede desfazer.
    const parcela = async (n: number) => {
      const id = await m.lancar();
      await executar(
        m.pool,
        'UPDATE lancamento SET parcelamento_id = :p, parcela_numero = :n WHERE id = :id',
        { p: compra, n, id },
      );
      return id;
    };
    const [antes, semMudanca] = [await parcela(2), await parcela(3)];
    await m.excluir(semMudanca);
    expect((await m.restaurar(semMudanca)).ok).toBe(true);
    await m.excluir(antes);
    await executar(m.pool, 'UPDATE parcelamento SET valor_parcela = 120 WHERE id = :p', { p: compra });
    await m.indisponivel(antes);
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

const json = async <T>(res: Response) => (await res.json()) as T;

async function cenarioHttp() {
  const l = await montarLedger();
  const base = (extra: object = {}) => ({
    valor: 10000,
    estabelecimento: `Compra ${crypto.randomUUID().slice(0, 6)}`,
    data: '2026-12-05',
    meioPagamentoId: l.contaPropria,
    responsavelId: l.titular,
    ...extra,
  });
  const criar = async (extra: object = {}, cabecalhos: Record<string, string> = {}) => {
    const res = await l.pedir('POST', '/lancamentos', base(extra), cabecalhos);
    expect(res.status).toBe(201);
    return json<LancamentoDto>(res);
  };
  const excluir = async (id: number, consulta = '') =>
    expect((await l.pedir('DELETE', `/lancamentos/${id}${consulta}`)).status).toBe(204);
  const restaurar = (id: number | string) => l.pedir('POST', `/lancamentos/${id}/restaurar`);
  const novoId = async (caminho: string, corpo: object) => {
    const res = await l.pedir('POST', caminho, corpo);
    expect(res.status).toBe(201);
    return (await json<{ id: number }>(res)).id;
  };
  const linhas = (id: number) =>
    l.contar('SELECT count(*)::int AS n FROM lancamento WHERE id = :id AND usuario_id = :u', {
      id,
      u: l.u.id,
    });
  const problema = async (res: Response, status: number, code: string) => {
    expect(res.status).toBe(status);
    expect((await json<{ code: string }>(res)).code).toBe(code);
  };
  return { ...l, base, criar, excluir, restaurar, novoId, linhas, problema };
}

describe('C-01: POST /lancamentos/:id/restaurar (HU-11 #5, RN-LAN-13 a RN-LAN-17)', () => {
  test('C-01 CA-01: volta igual, e os totais do mês, por responsável e do veículo voltam aos de antes', async () => {
    const m = await cenarioHttp();
    const mae = await m.novoId('/responsaveis', { nome: 'Mãe' });
    const veiculo = await m.novoId('/veiculos', { nome: 'Civic' });
    const etiqueta = await m.novoId('/etiquetas', { nome: 'Viagem' });
    const combustivel = await m.novoId('/categorias', { nome: 'Gasolina', combustivel: true });
    const dividido = await m.criar({
      etiquetaIds: [etiqueta],
      divisao: [
        { responsavelId: m.titular, valor: 6000 },
        { responsavelId: mae, valor: 4000 },
      ],
    });
    const abastecido = await m.criar({
      categoriaId: combustivel,
      abastecimento: { veiculoId: veiculo, odometroKm: 45000, precoLitro: 5899 },
    });
    const telas = async () => {
      const saida: unknown[] = [];
      for (const caminho of [
        '/mes/resumo?competencia=2026-12',
        '/a-receber',
        `/a-receber/${mae}`,
        `/veiculos/${veiculo}/estatisticas`,
        '/etiquetas',
        '/lancamentos?competencia=2026-12',
      ]) {
        const res = await m.pedir('GET', caminho);
        expect(res.status, caminho).toBe(200);
        saida.push(await res.json());
      }
      return saida;
    };
    const antes = await telas();
    for (const l of [dividido, abastecido]) await m.excluir(l.id);
    expect(await telas()).not.toEqual(antes);
    for (const l of [dividido, abastecido]) {
      const res = await m.restaurar(l.id);
      expect(res.status).toBe(200);
      expect(await json<LancamentoDto>(res)).toEqual(l);
    }
    expect(await telas()).toEqual(antes);
  });

  test('C-01 CA-02: o conferido volta não conferido e o item da fatura segue sem par', async () => {
    const m = await cenarioHttp();
    const cartao = await m.novoId('/meios-pagamento', {
      nome: 'Outro crédito',
      tipo: 'CREDITO',
      diaFechamento: 31,
      diaVencimento: 7,
    });
    const l = await m.criar({ valor: 1234, estabelecimento: 'Comper', meioPagamentoId: cartao });
    const res = await m.pedir(
      'POST',
      '/faturas/importar',
      formularioDaFatura(pdfDeFatura(['05/12 COMPER 12,34'], '12,34'), { meioPagamentoId: cartao }),
    );
    expect(res.status).toBe(201);
    const { fatura } = await json<ConferenciaDto>(res);
    const itens = () =>
      consultar(m.pool, 'SELECT lancamento_id, status FROM fatura_item WHERE fatura_id = :f', {
        f: fatura.id,
      });
    expect(await itens()).toEqual([{ LANCAMENTO_ID: l.id, STATUS: 'CONFERIDO' }]);
    await m.excluir(l.id, '?confirmarConferido=true');
    const semPar = await itens();
    expect(semPar).toEqual([{ LANCAMENTO_ID: null, STATUS: 'SO_NA_FATURA' }]);
    const volta = await json<LancamentoDto>(await m.restaurar(l.id));
    expect(volta).toMatchObject({ id: l.id, conferido: false });
    expect(await itens()).toEqual(semPar);
  });

  test('C-01 CA-03 (RN-ISO-03): cópia de outra pessoa, id inexistente e id malformado respondem o mesmo 404', async () => {
    const m = await cenarioHttp();
    const outra = await m.novoUsuario('Bia Intrusa');
    const l = await m.criar();
    await m.excluir(l.id);
    const respostas = [
      await outra.pedir('POST', `/lancamentos/${l.id}/restaurar`),
      await outra.pedir('POST', '/lancamentos/999999999/restaurar'),
      await m.restaurar('abc'),
    ];
    const corpos: unknown[] = [];
    for (const r of respostas) {
      expect(r.status).toBe(404);
      corpos.push(await corpoDoProblema(r));
    }
    expect(corpos[1]).toEqual(corpos[0]);
    expect(corpos[2]).toEqual(corpos[0]);
    expect(await m.linhas(l.id)).toBe(0);
    // A dona ainda consegue desfazer.
    expect((await m.restaurar(l.id)).status).toBe(200);
  });

  test('C-01 CA-04: passados 10 minutos → 409 RESTAURACAO_EXPIRADA e nada muda', async () => {
    const m = await cenarioHttp();
    const l = await m.criar();
    await m.excluir(l.id);
    m.relogio.avancar(10 * 60_000 + 1000);
    await m.problema(await m.restaurar(l.id), 409, 'RESTAURACAO_EXPIRADA');
    expect(await m.linhas(l.id)).toBe(0);
  });

  test('C-01 CA-05: fixo gerado de novo no mês → 409 RESTAURACAO_INDISPONIVEL e nada gravado', async () => {
    const m = await cenarioHttp();
    await m.novoId('/recorrencias', {
      descricao: 'Internet',
      valorPadrao: 9990,
      diaMes: 10,
      meioPagamentoId: m.contaPropria,
      responsavelId: m.titular,
      inicioCompetencia: '2026-12',
    });
    const gerar = async () =>
      expect((await m.pedir('POST', '/recorrencias/geracao', { competencia: '2026-12' })).status).toBe(200);
    const doMes = async () =>
      (await json<{ itens: LancamentoDto[] }>(await m.pedir('GET', '/lancamentos?competencia=2026-12')))
        .itens;
    await gerar();
    const [fixo] = await doMes();
    await m.excluir((fixo as LancamentoDto).id);
    await gerar();
    await m.problema(await m.restaurar((fixo as LancamentoDto).id), 409, 'RESTAURACAO_INDISPONIVEL');
    expect(await doMes()).toHaveLength(1);
  });

  test('C-01 CA-06: dois pedidos simultâneos → dois 200 e uma linha; o terceiro também devolve o atual', async () => {
    const m = await cenarioHttp();
    const l = await m.criar();
    await m.excluir(l.id);
    const respostas = await Promise.all([m.restaurar(l.id), m.restaurar(l.id)]);
    expect(respostas.map((r) => r.status)).toEqual([200, 200]);
    for (const r of respostas) expect((await json<LancamentoDto>(r)).id).toBe(l.id);
    expect(await m.linhas(l.id)).toBe(1);
    expect((await m.restaurar(l.id)).status).toBe(200);
  });

  test('C-01 CA-08: falha ao guardar a cópia → o lançamento não é excluído', async () => {
    const m = await cenarioHttp();
    const l = await m.criar();
    const caso = new ExcluirLancamento<Conexao>(new UnitOfWorkPostgres(m.pool), {
      guarda: new GuardaDeCotaPostgres(m.relogio),
      repos: (cx, u) => {
        const reais = criarRepositoriosLedger(cx, u);
        const lixeira = Object.assign(Object.create(Object.getPrototypeOf(reais.lixeira)), reais.lixeira, {
          guardar: async () => {
            throw new Error('falha simulada ao guardar');
          },
        });
        return { ...reais, lixeira };
      },
      cadastros: () => {
        throw new Error('não usado');
      },
      faturaFechada: () => new FaturaFechadaSempreAberta(),
      vinculoFatura: () => new SemVinculoFatura(),
      relogio: m.relogio,
      sha256: (t) => t,
    });
    await expect(
      caso.rodar({ id: l.id, confirmarConferido: false }, ctxDe({ id: m.u.id, papel: 'USER' })),
    ).rejects.toThrow('falha simulada ao guardar');
    expect(await m.linhas(l.id)).toBe(1);
  });

  test('C-01 CA-12: cota do mês cheia por lançamentos novos → COTA_EXCEDIDA e nada muda', async () => {
    const m = await cenarioHttp();
    await atribuirPlano(m.pool, m.u.id, { lancamentosPorMes: 2 });
    const l = await m.criar();
    await m.criar();
    await m.excluir(l.id);
    const novo = await m.criar();
    await m.problema(await m.restaurar(l.id), 422, 'COTA_EXCEDIDA');
    expect(await m.linhas(l.id)).toBe(0);
    await m.excluir(novo.id);
    expect((await m.restaurar(l.id)).status).toBe(200);
  });

  test('C-01 CA-06 (RNF-21): repetir o POST original com a mesma chave após restaurar → 404, sem duplicar', async () => {
    const m = await cenarioHttp();
    const corpo = m.base();
    const chave = { 'Idempotency-Key': `k-${crypto.randomUUID()}` };
    const l = await m.criar(corpo, chave);
    await m.excluir(l.id);
    expect((await m.pedir('POST', '/lancamentos', corpo, chave)).status).toBe(404);
    expect((await m.restaurar(l.id)).status).toBe(200);
    expect((await m.pedir('POST', '/lancamentos', corpo, chave)).status).toBe(404);
    expect(
      await m.contar('SELECT count(*)::int AS n FROM lancamento WHERE usuario_id = :u', { u: m.u.id }),
    ).toBe(1);
  });

  test('C-01 CA-03: token de agente não restaura (401)', async () => {
    const m = await cenarioHttp();
    const l = await m.criar();
    await m.excluir(l.id);
    const { token } = await json<{ token: string }>(
      await m.pedir('POST', '/tokens-api', {
        nome: 'Agente',
        validadeDias: 30,
        escopos: ['lancamentos:criar'],
      }),
    );
    const res = await m.app.request(`/api/v1/lancamentos/${l.id}/restaurar`, {
      method: 'POST',
      headers: { 'X-Real-IP': '198.51.100.88', Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(401);
    expect(await m.linhas(l.id)).toBe(0);
  });
});
