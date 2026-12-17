import { describe, expect, test } from 'bun:test';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import type { DadosLancamento } from '../../../src/modules/ledger/domain/lancamento';
import type { DadosParcelamento } from '../../../src/modules/ledger/domain/parcelamento';
import type { DadosRecorrencia } from '../../../src/modules/ledger/domain/recorrencia';
import type { RepositoriosLedger } from '../../../src/modules/ledger/domain/repositorios';
import { criarRepositoriosLedger } from '../../../src/modules/ledger/infra/repositorios-postgres';
import { Competencia, ok, type Result } from '../../../src/shared-kernel';
import { cadastrosBasicos } from '../../support/lancamentos';
import { obterBancoDeTeste } from '../../support/postgres';
import { criarUsuarioDeTeste } from '../../support/usuarios';

/** Uma UoW (transação) por chamada, como nos casos de uso. */
async function uow<T>(usuarioId: number, fn: (r: RepositoriosLedger) => Promise<T>): Promise<T> {
  const { pool } = await obterBancoDeTeste();
  const r = await new UnitOfWorkPostgres(pool).executar(async (cx) =>
    ok(await fn(criarRepositoriosLedger(cx, usuarioId))),
  );
  return (r as Extract<Result<T>, { ok: true }>).valor;
}

async function cenario() {
  const { pool } = await obterBancoDeTeste();
  const u = await criarUsuarioDeTeste(pool);
  const c = await cadastrosBasicos(pool, u.id);
  return { u, c };
}

type Cad = Awaited<ReturnType<typeof cenario>>['c'];

const recorrencia = (c: Cad, o: Partial<DadosRecorrencia> = {}): DadosRecorrencia => ({
  descricao: 'Aluguel',
  estabelecimento: 'Imobiliária',
  tipo: 'DESPESA',
  valorPadrao: 150000,
  valorVariavel: false,
  diaMes: 5,
  meioPagamentoId: c.contaPropriaId,
  responsavelId: c.titularId,
  categoriaId: null,
  inicioCompetencia: Competencia.de(2026, 1),
  ...o,
});

const parcelamento = (c: Cad, o: Partial<DadosParcelamento> = {}): DadosParcelamento => ({
  descricao: 'Geladeira',
  estabelecimento: 'Loja',
  valorParcela: 10000,
  totalParcelas: 4,
  dataCompra: '2026-08-10',
  primeiraCompetencia: Competencia.de(2026, 8),
  meioPagamentoId: c.creditoId,
  responsavelId: c.titularId,
  categoriaId: null,
  ...o,
});

const lanc = (c: Cad, o: Partial<DadosLancamento> = {}): DadosLancamento => ({
  tipo: 'DESPESA',
  data: '2026-12-05',
  competencia: Competencia.de(2026, 12),
  competenciaManual: false,
  estabelecimento: 'Imobiliária',
  estabelecimentoNormalizado: 'imobiliaria',
  observacao: null,
  valor: 150000,
  meioPagamentoId: c.contaPropriaId,
  responsavelId: c.titularId,
  categoriaId: null,
  pagoComReserva: false,
  aConfirmar: false,
  conferido: false,
  conferidoEm: null,
  parcelamentoId: null,
  recorrenciaId: null,
  parcelaNumero: null,
  importacaoId: null,
  chaveImportacao: null,
  ...o,
});

describe('parcela_numero real (RN-PAR-01, RF-PAR)', () => {
  test('inserir com parcelaNumero 3 → buscar devolve parcelaNumero 3 e parcelaTotal 4', async () => {
    const { u, c } = await cenario();
    const pid = await uow(u.id, (r) => r.parcelamentos.criar(parcelamento(c)));
    const id = await uow(u.id, (r) =>
      r.lancamentos.inserir(lanc(c, { parcelamentoId: pid, parcelaNumero: 3, meioPagamentoId: c.creditoId })),
    );
    const v = await uow(u.id, (r) => r.lancamentos.buscar(id));
    expect(v?.parcelaNumero).toBe(3);
    expect(v?.parcelaTotal).toBe(4);
  });

  test('daParcelamento ordena por parcela_numero; excluirVarios; atualizarParcela; atualizarCategoria', async () => {
    const { u, c } = await cenario();
    const pid = await uow(u.id, (r) => r.parcelamentos.criar(parcelamento(c)));
    const ids: number[] = [];
    for (const n of [3, 1, 2]) {
      ids.push(
        await uow(u.id, (r) =>
          r.lancamentos.inserir(
            lanc(c, {
              parcelamentoId: pid,
              parcelaNumero: n,
              meioPagamentoId: c.creditoId,
              competencia: Competencia.de(2026, 7 + n),
              valor: 10000,
            }),
          ),
        ),
      );
    }
    const lista = await uow(u.id, (r) => r.lancamentos.daParcelamento(pid));
    expect(lista.map((l) => l.parcelaNumero)).toEqual([1, 2, 3]);
    await uow(u.id, (r) =>
      r.lancamentos.atualizarParcela(ids[0] as number, {
        valor: 12345,
        responsavelId: c.titularId,
        categoriaId: c.mercadoId,
      }),
    );
    const a = await uow(u.id, (r) => r.lancamentos.buscar(ids[0] as number));
    expect(a?.valor).toBe(12345);
    expect(a?.categoriaId).toBe(c.mercadoId);
    await uow(u.id, (r) => r.lancamentos.atualizarCategoria(ids[1] as number, c.mercadoId));
    expect((await uow(u.id, (r) => r.lancamentos.buscar(ids[1] as number)))?.categoriaId).toBe(c.mercadoId);
    await uow(u.id, (r) => r.lancamentos.excluirVarios([ids[0] as number, ids[1] as number]));
    expect(await uow(u.id, (r) => r.lancamentos.daParcelamento(pid))).toHaveLength(1);
    await uow(u.id, (r) => r.lancamentos.excluirVarios([]));
  });
});

describe('recorrências (RF-REC, RN-REC)', () => {
  test('inserirSeAusente: id e depois null; a transação continua usável', async () => {
    const { u, c } = await cenario();
    const rid = await uow(u.id, (r) => r.recorrencias.criar(recorrencia(c)));
    const { pool } = await obterBancoDeTeste();
    const resultado = await new UnitOfWorkPostgres(pool).executar(async (cx) => {
      const r = criarRepositoriosLedger(cx, u.id);
      const a = await r.lancamentos.inserirSeAusente(lanc(c, { recorrenciaId: rid }));
      const b = await r.lancamentos.inserirSeAusente(lanc(c, { recorrenciaId: rid }));
      const outra = await r.lancamentos.inserirSeAusente(
        lanc(c, { recorrenciaId: rid, competencia: Competencia.de(2027, 1) }),
      );
      return ok({ a, b, outra });
    });
    const v = (resultado as Extract<Result<unknown>, { ok: true }>).valor as {
      a: number | null;
      b: number | null;
      outra: number | null;
    };
    expect(typeof v.a).toBe('number');
    expect(v.b).toBeNull();
    expect(typeof v.outra).toBe('number');
  });

  test('inserirSeAusente não absorve violação de ux_lanc_parcela (relança)', async () => {
    const { u, c } = await cenario();
    const pid = await uow(u.id, (r) => r.parcelamentos.criar(parcelamento(c)));
    const dup = lanc(c, { parcelamentoId: pid, parcelaNumero: 2, meioPagamentoId: c.creditoId });
    await uow(u.id, (r) => r.lancamentos.inserir(dup));
    await expect(uow(u.id, (r) => r.lancamentos.inserirSeAusente(dup))).rejects.toThrow(/UX_LANC_PARCELA/i);
  });

  test('aplicaveis ignora pausada, encerrada antes e iniciada depois; ordenado por id', async () => {
    const { u, c } = await cenario();
    const ativa = await uow(u.id, (r) => r.recorrencias.criar(recorrencia(c)));
    const pausada = await uow(u.id, (r) => r.recorrencias.criar(recorrencia(c, { descricao: 'P' })));
    await uow(u.id, (r) => r.recorrencias.definirAtiva(pausada, false));
    const encerrada = await uow(u.id, (r) => r.recorrencias.criar(recorrencia(c, { descricao: 'E' })));
    await uow(u.id, (r) => r.recorrencias.encerrar(encerrada, Competencia.de(2026, 11)));
    await uow(u.id, (r) =>
      r.recorrencias.criar(recorrencia(c, { descricao: 'F', inicioCompetencia: Competencia.de(2027, 1) })),
    );
    const ativa2 = await uow(u.id, (r) =>
      r.recorrencias.criar(recorrencia(c, { descricao: 'A', inicioCompetencia: Competencia.de(2026, 12) })),
    );
    const lista = await uow(u.id, (r) => r.recorrencias.aplicaveis(Competencia.de(2026, 12)));
    expect(lista.map((x) => x.id)).toEqual([ativa, ativa2]);
    expect(lista[0]?.valorPadrao).toBe(150000);
    expect(lista[0]?.inicioCompetencia.toString()).toBe('2026-01');
    const todas = await uow(u.id, (r) => r.recorrencias.listar());
    expect(todas).toHaveLength(5);
    expect(todas.find((x) => x.id === encerrada)?.fimCompetencia?.toString()).toBe('2026-11');
    expect(todas.find((x) => x.id === ativa)?.meioNome).toBe('Conta própria');
  });

  test('geradas lista as recorrências do mês; valoresAnteriores usa o valor editado de 2026-12 e, sem ele, o mês mais antigo existente', async () => {
    const { u, c } = await cenario();
    const r1 = await uow(u.id, (r) => r.recorrencias.criar(recorrencia(c, { valorVariavel: true })));
    const r2 = await uow(u.id, (r) =>
      r.recorrencias.criar(recorrencia(c, { descricao: 'Luz', valorVariavel: true })),
    );
    await uow(u.id, async (r) => {
      await r.lancamentos.inserir(
        lanc(c, { recorrenciaId: r1, valor: 150000, competencia: Competencia.de(2026, 11) }),
      );
      await r.lancamentos.inserir(
        lanc(c, { recorrenciaId: r1, valor: 163250, competencia: Competencia.de(2026, 12) }),
      );
      // r2 só tem lançamento em 2026-10 (2026-12 não existe).
      await r.lancamentos.inserir(
        lanc(c, { recorrenciaId: r2, valor: 7001, competencia: Competencia.de(2026, 10) }),
      );
      await r.lancamentos.inserir(
        lanc(c, { recorrenciaId: r2, valor: 9999, competencia: Competencia.de(2027, 2) }),
      );
    });
    const ant = await uow(u.id, (r) => r.recorrencias.valoresAnteriores(Competencia.de(2027, 1)));
    expect(ant.get(r1)).toBe(163250);
    expect(ant.get(r2)).toBe(7001);
    const ger = await uow(u.id, (r) => r.recorrencias.geradas(Competencia.de(2026, 12)));
    expect([...ger]).toEqual([r1]);
  });

  test('excluir com lançamento gerado → RECORRENCIA_COM_LANCAMENTOS; sem lançamento → ok', async () => {
    const { u, c } = await cenario();
    const com = await uow(u.id, (r) => r.recorrencias.criar(recorrencia(c)));
    const sem = await uow(u.id, (r) => r.recorrencias.criar(recorrencia(c, { descricao: 'X' })));
    await uow(u.id, (r) => r.lancamentos.inserir(lanc(c, { recorrenciaId: com })));
    const a = await uow(u.id, (r) => r.recorrencias.excluir(com));
    expect(a.ok).toBe(false);
    if (!a.ok) expect(a.erro.code).toBe('RECORRENCIA_COM_LANCAMENTOS');
    const b = await uow(u.id, (r) => r.recorrencias.excluir(sem));
    expect(b.ok).toBe(true);
    expect(await uow(u.id, (r) => r.recorrencias.buscar(sem))).toBeNull();
  });

  test('criar/atualizar/buscar/buscarParaAtualizar/encerrar', async () => {
    const { u, c } = await cenario();
    const id = await uow(u.id, (r) => r.recorrencias.criar(recorrencia(c, { categoriaId: c.mercadoId })));
    await uow(u.id, (r) =>
      r.recorrencias.atualizar(
        id,
        recorrencia(c, { descricao: 'Novo', valorPadrao: 99999, diaMes: 31, valorVariavel: true }),
      ),
    );
    const v = await uow(u.id, (r) => r.recorrencias.buscar(id));
    expect(v?.descricao).toBe('Novo');
    expect(v?.valorPadrao).toBe(99999);
    expect(v?.diaMes).toBe(31);
    expect(v?.valorVariavel).toBe(true);
    expect(v?.categoriaId).toBeNull();
    const p = await uow(u.id, (r) => r.recorrencias.buscarParaAtualizar(id));
    expect(p?.ativa).toBe(true);
    expect(p?.fimCompetencia).toBeNull();
  });
});

describe('parcelamentos (RF-PAR)', () => {
  test('aVencer agrupa por competência (somas em centavos); cancelado sem futuras não aparece', async () => {
    const { u, c } = await cenario();
    const p1 = await uow(u.id, (r) => r.parcelamentos.criar(parcelamento(c)));
    const p2 = await uow(u.id, (r) =>
      r.parcelamentos.criar(parcelamento(c, { descricao: 'TV', valorParcela: 25050, totalParcelas: 2 })),
    );
    const p3 = await uow(u.id, (r) =>
      r.parcelamentos.criar(parcelamento(c, { descricao: 'Cancelado', totalParcelas: 2 })),
    );
    await uow(u.id, async (r) => {
      for (let n = 1; n <= 4; n++) {
        await r.lancamentos.inserir(
          lanc(c, {
            parcelamentoId: p1,
            parcelaNumero: n,
            valor: 10000,
            competencia: Competencia.de(2026, 7 + n),
            meioPagamentoId: c.creditoId,
          }),
        );
      }
      for (let n = 1; n <= 2; n++) {
        await r.lancamentos.inserir(
          lanc(c, {
            parcelamentoId: p2,
            parcelaNumero: n,
            valor: 25050,
            competencia: Competencia.de(2026, 7 + n),
            meioPagamentoId: c.creditoId,
          }),
        );
      }
      // p3: só a parcela 1 (conferida, no passado) sobrou após o cancelamento.
      await r.lancamentos.inserir(
        lanc(c, {
          parcelamentoId: p3,
          parcelaNumero: 1,
          valor: 10000,
          competencia: Competencia.de(2026, 7),
          meioPagamentoId: c.creditoId,
        }),
      );
      await r.parcelamentos.marcarCancelado(p3);
    });
    const lista = await uow(u.id, (r) => r.parcelamentos.aVencer(Competencia.de(2026, 8)));
    expect(lista.map((l) => [l.competencia.toString(), l.quantidade, l.total])).toEqual([
      ['2026-08', 2, 35050],
      ['2026-09', 2, 35050],
      ['2026-10', 1, 10000],
      ['2026-11', 1, 10000],
    ]);
    const v = await uow(u.id, (r) => r.parcelamentos.buscar(p1, Competencia.de(2026, 10)));
    expect(v?.parcelasRestantes).toBe(2);
    expect(v?.valorRestante).toBe(20000);
    expect(v?.canceladoEm).toBeNull();
    const cancelado = await uow(u.id, (r) => r.parcelamentos.buscar(p3, Competencia.de(2026, 8)));
    expect(cancelado?.canceladoEm).toBeInstanceOf(Date);
    expect(cancelado?.parcelasRestantes).toBe(0);
    expect(cancelado?.valorRestante).toBe(0);
    const todos = await uow(u.id, (r) => r.parcelamentos.listar(Competencia.de(2026, 8)));
    expect(todos).toHaveLength(3);
    await uow(u.id, (r) =>
      r.parcelamentos.atualizar(p1, {
        valorParcela: 11111,
        responsavelId: c.titularId,
        categoriaId: c.mercadoId,
      }),
    );
    const at = await uow(u.id, (r) => r.parcelamentos.buscarParaAtualizar(p1));
    expect(at?.valorParcela).toBe(11111);
    expect(at?.categoriaId).toBe(c.mercadoId);
    expect(at?.dataCompra).toBe('2026-08-10');
    expect(at?.primeiraCompetencia.toString()).toBe('2026-08');
  });
});

describe('isolamento nos repositórios (RN-ISO-01..03)', () => {
  test('B não enxerga recorrência/parcelamento de A', async () => {
    const a = await cenario();
    const b = await cenario();
    const rid = await uow(a.u.id, (r) => r.recorrencias.criar(recorrencia(a.c)));
    const pid = await uow(a.u.id, (r) => r.parcelamentos.criar(parcelamento(a.c)));
    await uow(a.u.id, (r) =>
      r.lancamentos.inserir(
        lanc(a.c, {
          parcelamentoId: pid,
          parcelaNumero: 1,
          meioPagamentoId: a.c.creditoId,
          competencia: Competencia.de(2026, 9),
        }),
      ),
    );
    const mes = Competencia.de(2026, 12);
    expect(await uow(b.u.id, (r) => r.recorrencias.buscar(rid))).toBeNull();
    expect(await uow(b.u.id, (r) => r.recorrencias.buscarParaAtualizar(rid))).toBeNull();
    expect(await uow(b.u.id, (r) => r.recorrencias.listar())).toEqual([]);
    expect(await uow(b.u.id, (r) => r.recorrencias.aplicaveis(mes))).toEqual([]);
    expect(await uow(b.u.id, (r) => r.parcelamentos.buscar(pid, mes))).toBeNull();
    expect(await uow(b.u.id, (r) => r.parcelamentos.buscarParaAtualizar(pid))).toBeNull();
    expect(await uow(b.u.id, (r) => r.parcelamentos.listar(mes))).toEqual([]);
    expect(await uow(b.u.id, (r) => r.parcelamentos.aVencer(Competencia.de(2026, 8)))).toEqual([]);
    expect(await uow(b.u.id, (r) => r.lancamentos.daParcelamento(pid))).toEqual([]);
    // Escrita cruzada não afeta A.
    await uow(b.u.id, (r) => r.recorrencias.definirAtiva(rid, false));
    await uow(b.u.id, (r) => r.parcelamentos.marcarCancelado(pid));
    expect((await uow(a.u.id, (r) => r.recorrencias.buscar(rid)))?.ativa).toBe(true);
    expect((await uow(a.u.id, (r) => r.parcelamentos.buscar(pid, mes)))?.canceladoEm).toBeNull();
  });
});
