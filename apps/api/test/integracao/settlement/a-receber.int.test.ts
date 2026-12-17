import { describe, expect, test } from 'bun:test';
import type { AcertoDto, AReceberDto, ExtratoResponsavelDto } from '@extrato/shared';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { sha256Hex } from '../../../src/infra/sha256';
import { ConsultaPorResponsavelPostgres } from '../../../src/modules/ledger/infra/consulta-por-responsavel-postgres';
import { criarConsultaCadastros } from '../../../src/modules/registry/application/consulta-cadastros';
import { criarRepositoriosRegistry } from '../../../src/modules/registry/infra/repositorios-postgres';
import { RegistrarAcerto } from '../../../src/modules/settlement/application/registrar-acerto';
import { AcertoRepositorioPostgres } from '../../../src/modules/settlement/infra/acerto-repositorio-postgres';
import { IdempotenciaAcertoPostgres } from '../../../src/modules/settlement/infra/idempotencia-acerto-postgres';
import { inserirLancamentoDireto } from '../../support/lancamentos';
import { montarLedger } from '../../support/ledger-http';

const corpo = async <T>(res: Response) => (await res.json()) as T;
type Ledger = Awaited<ReturnType<typeof montarLedger>>;

async function criarResponsavel(l: Ledger, nome: string): Promise<number> {
  const res = await l.pedir('POST', '/responsaveis', { nome });
  expect(res.status).toBe(201);
  return (await corpo<{ id: number }>(res)).id;
}

const lancar = (l: Ledger, responsavelId: number, valor: number, extra: Record<string, unknown> = {}) =>
  inserirLancamentoDireto(l.pool, l.u.id, {
    meioId: l.credito,
    responsavelId,
    valor,
    tipo: 'DESPESA',
    ...extra,
  });

const aReceber = async (l: Ledger) => corpo<AReceberDto>(await l.pedir('GET', '/a-receber'));
const extrato = async (l: Ledger, id: number) =>
  corpo<ExtratoResponsavelDto>(await l.pedir('GET', `/a-receber/${id}`));
const acerto = (l: Ledger, id: number, dados: Record<string, unknown>, cab: Record<string, string> = {}) =>
  l.pedir('POST', `/a-receber/${id}/acertos`, { data: '2026-12-05', sentido: 'RECEBIDO', ...dados }, cab);
const contarAcertos = (l: Ledger) =>
  l.contar('SELECT COUNT(*) AS n FROM acerto WHERE usuario_id = :u', { u: l.u.id });

describe('HU-23: a receber por responsável (RF-ARE-01..03, RN-ARE-02/03)', () => {
  test('HU-23 #1: despesas da Mãe (35000) e estorno (1000) dão saldo 34000; titular fora; inativo com saldo aparece', async () => {
    const l = await montarLedger();
    const mae = await criarResponsavel(l, 'Mãe');
    const tio = await criarResponsavel(l, 'Tio');
    await lancar(l, mae, 20000);
    await lancar(l, mae, 15000, { data: '2026-11-03' });
    await lancar(l, mae, 1000, { tipo: 'ESTORNO' });
    await lancar(l, tio, 500);
    await lancar(l, l.titular, 9999);
    expect((await l.pedir('POST', `/responsaveis/${tio}/inativar`)).status).toBe(200);
    const sem = await criarResponsavel(l, 'Sem Saldo');
    expect((await l.pedir('POST', `/responsaveis/${sem}/inativar`)).status).toBe(200);

    const r = await aReceber(l);
    expect(r.itens).toEqual([
      { responsavel: { id: mae, nome: 'Mãe', ativo: true }, saldo: 34000, situacao: 'DEVE_A_VOCE' },
      { responsavel: { id: tio, nome: 'Tio', ativo: false }, saldo: 500, situacao: 'DEVE_A_VOCE' },
    ]);
    expect(r.totalAReceber).toBe(34500);
  });

  test('HU-23 #2: extrato com despesas, estornos e acertos em data decrescente', async () => {
    const l = await montarLedger();
    const mae = await criarResponsavel(l, 'Mãe');
    const d1 = await lancar(l, mae, 20000, { data: '2026-12-01', estabelecimento: 'Mercado' });
    const est = await lancar(l, mae, 1000, {
      data: '2026-12-04',
      tipo: 'ESTORNO',
      estabelecimento: 'Mercado',
    });
    const a = await corpo<AcertoDto>(await acerto(l, mae, { valor: 5000, data: '2026-12-03' }));

    const e = await extrato(l, mae);
    expect(e.saldo).toBe(14000);
    expect(e.situacao).toBe('DEVE_A_VOCE');
    expect(e.truncado).toBe(false);
    expect(e.movimentos.map((m) => `${m.origem}:${m.id}:${m.data}`)).toEqual([
      `LANCAMENTO:${est}:2026-12-04`,
      `ACERTO:${a.id}:2026-12-03`,
      `LANCAMENTO:${d1}:2026-12-01`,
    ]);
    expect(e.movimentos[0]).toMatchObject({
      tipo: 'ESTORNO',
      valor: 1000,
      descricao: 'Mercado',
      parcela: null,
    });
  });

  test('HU-23 #3: acerto RECEBIDO baixa o saldo e PAGO sobe; excluir devolve o saldo (204)', async () => {
    const l = await montarLedger();
    const mae = await criarResponsavel(l, 'Mãe');
    await lancar(l, mae, 20000);
    const rec = await acerto(l, mae, { valor: 10000, observacao: 'Pix' });
    expect(rec.status).toBe(201);
    const dto = await corpo<AcertoDto>(rec);
    expect(dto).toMatchObject({ responsavelId: mae, valor: 10000, sentido: 'RECEBIDO', observacao: 'Pix' });
    expect((await extrato(l, mae)).saldo).toBe(10000);
    await acerto(l, mae, { valor: 2500, sentido: 'PAGO' });
    expect((await extrato(l, mae)).saldo).toBe(12500);

    expect((await l.pedir('DELETE', `/a-receber/acertos/${dto.id}`)).status).toBe(204);
    expect((await extrato(l, mae)).saldo).toBe(22500);
    expect((await l.pedir('DELETE', `/a-receber/acertos/${dto.id}`)).status).toBe(404);
  });

  test('HU-23 #4: acertos acima das despesas deixam o saldo negativo (VOCE_DEVE) fora do total', async () => {
    const l = await montarLedger();
    const mae = await criarResponsavel(l, 'Mãe');
    const tia = await criarResponsavel(l, 'Tia');
    await lancar(l, mae, 10000);
    await lancar(l, tia, 3000);
    await acerto(l, mae, { valor: 12000 });
    const r = await aReceber(l);
    expect(r.itens.find((i) => i.responsavel.id === mae)).toMatchObject({
      saldo: -2000,
      situacao: 'VOCE_DEVE',
    });
    expect(r.totalAReceber).toBe(3000);
    await acerto(l, mae, { valor: 2000, sentido: 'PAGO' });
    expect((await aReceber(l)).itens.find((i) => i.responsavel.id === mae)?.situacao).toBe('QUITADO');
  });

  test('RN-ARE-02: despesa paga com a reserva e de outra competência contam no saldo', async () => {
    const l = await montarLedger();
    const mae = await criarResponsavel(l, 'Mãe');
    await lancar(l, mae, 1000, { data: '2026-05-10' });
    await lancar(l, mae, 2000, { data: '2027-02-10' });
    const reserva = await l.pedir('POST', '/lancamentos', {
      valor: 4000,
      estabelecimento: 'Reserva',
      data: '2026-12-02',
      meioPagamentoId: l.contaPropria,
      responsavelId: mae,
      pagoComReserva: true,
    });
    expect(reserva.status).toBe(201);
    expect((await aReceber(l)).totalAReceber).toBe(7000);
  });

  test('UC-13: acerto para o titular é 422; valor 0 é 400; data futura é 400; extrato do titular é 404', async () => {
    const l = await montarLedger();
    const titular = await acerto(l, l.titular, { valor: 100 });
    expect(titular.status).toBe(422);
    expect((await corpo<{ code: string; detail: string }>(titular)).code).toBe('ACERTO_COM_TITULAR');
    expect((await l.pedir('GET', `/a-receber/${l.titular}`)).status).toBe(404);

    const mae = await criarResponsavel(l, 'Mãe');
    expect((await acerto(l, mae, { valor: 0 })).status).toBe(400);
    const futura = await acerto(l, mae, { valor: 100, data: '2026-12-08' });
    expect(futura.status).toBe(400);
    expect(await corpo<{ code: string; detail: string }>(futura)).toMatchObject({
      code: 'DATA_INVALIDA',
      detail: 'A data do acerto não pode ser futura.',
    });
    expect((await acerto(l, mae, { valor: 100, data: '2026-12-07' })).status).toBe(201);
    expect(await contarAcertos(l)).toBe(1);
  });

  test('RN-ARE-05: o extrato mostra no máximo 200 movimentos e marca truncado', async () => {
    const l = await montarLedger();
    const mae = await criarResponsavel(l, 'Mãe');
    for (let i = 0; i < 201; i++) await lancar(l, mae, 100, { data: '2026-12-01' });
    const e = await extrato(l, mae);
    expect(e.movimentos).toHaveLength(200);
    expect(e.truncado).toBe(true);
    expect(e.saldo).toBe(20100);
  });
});

describe('Idempotency-Key do acerto (RNF-21, RF-ARE-03)', () => {
  test('mesma chave e mesmo corpo: um acerto, duas respostas 201; corpo diferente: 409; chave ruim: 400', async () => {
    const l = await montarLedger();
    const mae = await criarResponsavel(l, 'Mãe');
    const chave = { 'Idempotency-Key': `k-${crypto.randomUUID()}` };
    const r1 = await acerto(l, mae, { valor: 1000 }, chave);
    const r2 = await acerto(l, mae, { valor: 1000 }, chave);
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(r1.headers.get('Idempotency-Replayed')).toBeNull();
    expect(r2.headers.get('Idempotency-Replayed')).toBe('true');
    expect((await corpo<AcertoDto>(r2)).id).toBe((await corpo<AcertoDto>(r1)).id);
    expect(await contarAcertos(l)).toBe(1);

    const outro = await acerto(l, mae, { valor: 1001 }, chave);
    expect(outro.status).toBe(409);
    expect((await corpo<{ code: string }>(outro)).code).toBe('IDEMPOTENCIA_CONFLITO');
    const ruim = await acerto(l, mae, { valor: 1000 }, { 'Idempotency-Key': 'x' });
    expect(ruim.status).toBe(400);
    expect((await corpo<{ code: string }>(ruim)).code).toBe('IDEMPOTENCIA_CHAVE_INVALIDA');
  });

  test('replay da mesma chave depois de excluir o acerto → 404 (não recria nem devolve o excluído)', async () => {
    const l = await montarLedger();
    const mae = await criarResponsavel(l, 'Mãe');
    const chave = { 'Idempotency-Key': `k-${crypto.randomUUID()}` };
    const r1 = await acerto(l, mae, { valor: 1000 }, chave);
    expect(r1.status).toBe(201);
    const { id } = await corpo<AcertoDto>(r1);
    expect((await l.pedir('DELETE', `/a-receber/acertos/${id}`)).status).toBe(204);
    const replay = await acerto(l, mae, { valor: 1000 }, chave);
    expect(replay.status).toBe(404);
    expect((await corpo<{ code: string }>(replay)).code).toBe('RECURSO_NAO_ENCONTRADO');
    expect(await contarAcertos(l)).toBe(0);
  });

  test('dois POST simultâneos com a mesma chave gravam um só acerto', async () => {
    const l = await montarLedger();
    const mae = await criarResponsavel(l, 'Mãe');
    const chave = { 'Idempotency-Key': `k-${crypto.randomUUID()}` };
    const [a, b] = await Promise.all([
      acerto(l, mae, { valor: 700 }, chave),
      acerto(l, mae, { valor: 700 }, chave),
    ]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect((await corpo<AcertoDto>(a)).id).toBe((await corpo<AcertoDto>(b)).id);
    expect(await contarAcertos(l)).toBe(1);
  });

  test('RNF-20: se vincular a chave falha, nenhum acerto fica e a chave é liberada', async () => {
    const l = await montarLedger();
    const mae = await criarResponsavel(l, 'Mãe');
    const falhando = new RegistrarAcerto(new UnitOfWorkPostgres(l.pool), {
      repos: (cx, usuarioId) => {
        const idempotencia = new IdempotenciaAcertoPostgres(cx, usuarioId);
        idempotencia.vincular = async () => {
          throw new Error('falha injetada');
        };
        return { acertos: new AcertoRepositorioPostgres(cx, usuarioId), idempotencia };
      },
      cadastros: (cx, usuarioId) => criarConsultaCadastros(criarRepositoriosRegistry(cx, usuarioId)),
      porResponsavel: (cx, usuarioId) => new ConsultaPorResponsavelPostgres(cx, usuarioId),
      relogio: l.relogio,
      sha256: sha256Hex,
    });
    const chave = `k-${crypto.randomUUID()}`;
    const dados = { valor: 900, data: '2026-12-05', sentido: 'RECEBIDO' as const, observacao: null };
    await expect(
      falhando.rodar(
        { responsavelId: mae, dados, chave },
        { usuarioId: l.u.id, papel: 'USER', requestId: 't' },
      ),
    ).rejects.toThrow('falha injetada');
    expect(await contarAcertos(l)).toBe(0);
    expect(
      await l.contar('SELECT COUNT(*) AS n FROM idempotencia WHERE usuario_id = :u AND chave = :c', {
        u: l.u.id,
        c: chave,
      }),
    ).toBe(0);
    const ok = await acerto(l, mae, { valor: 900 }, { 'Idempotency-Key': chave });
    expect(ok.status).toBe(201);
  });
});

describe('isolamento de a receber (RN-ISO-01..03)', () => {
  test('acerto de B não muda o saldo de A e a lista de B não traz responsáveis de A', async () => {
    const l = await montarLedger();
    const maeA = await criarResponsavel(l, 'Mãe de A');
    await lancar(l, maeA, 5000);
    const b = await l.novoUsuario('Bruno Receber');
    const respB = (await corpo<{ id: number }>(await b.pedir('POST', '/responsaveis', { nome: 'Tia B' }))).id;
    const post = await b.pedir('POST', `/a-receber/${respB}/acertos`, {
      valor: 100,
      data: '2026-12-01',
      sentido: 'RECEBIDO',
    });
    expect(post.status).toBe(201);
    expect((await aReceber(l)).totalAReceber).toBe(5000);
    const listaB = await corpo<AReceberDto>(await b.pedir('GET', '/a-receber'));
    expect(listaB.itens.map((i) => i.responsavel.id)).toEqual([respB]);
    expect((await b.pedir('GET', `/a-receber/${maeA}`)).status).toBe(404);
    expect(
      (await b.pedir('POST', `/a-receber/${maeA}/acertos`, { valor: 1, data: '2026-12-01', sentido: 'PAGO' }))
        .status,
    ).toBe(404);
  });
});
