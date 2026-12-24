import { describe, expect, test } from 'bun:test';
import { portasDosLembretes } from '../../../src/composicao';
import type { Conexao } from '../../../src/infra/postgres/conexao';
import type { Vencimento } from '../../../src/modules/lembretes/domain/vencimentos';
import { contaComLembretes } from '../../support/lembretes';
import { emTransacao, executar, obterBancoDeTeste } from '../../support/postgres';

const portas = portasDosLembretes();

async function montar() {
  const { pool } = await obterBancoDeTeste();
  const ler = <T>(fn: (cx: Conexao) => Promise<T>) => emTransacao(pool, fn);
  /** Só as contas do teste: o banco é compartilhado com os outros arquivos. */
  const contasEntre = async (ids: number[], limite = 1000) => {
    const todas = await ler((cx) => portas.contas(cx, Math.min(...ids) - 1, limite));
    return todas.filter((c) => ids.includes(c.usuarioId));
  };
  return { pool, ler, contasEntre };
}

describe('portas de leitura dos lembretes (RN-LEM-01, 02, 03, 04 e 06)', () => {
  test('LEM CA-10 e CA-01: só conta ativa, sem assinatura cancelada e com ao menos um lembrete ligado', async () => {
    const { pool, contasEntre } = await montar();
    const desligada = await contaComLembretes(pool, { faturas: false, fixos: false });
    const soFaturas = await contaComLembretes(pool, { fixos: false, fuso: 'America/Noronha' });
    const soFixos = await contaComLembretes(pool, { faturas: false });
    const bloqueada = await contaComLembretes(pool, { status: 'BLOQUEADO' });
    const cancelada = await contaComLembretes(pool);
    const leitura = await contaComLembretes(pool);
    for (const [u, status] of [
      [cancelada.id, 'CANCELADA'],
      [leitura.id, 'SOMENTE_LEITURA'],
    ] as const) {
      await executar(
        pool,
        `INSERT INTO assinatura (usuario_id, plano_id, status) SELECT :u, id, :s FROM plano WHERE padrao
         ON CONFLICT (usuario_id) DO UPDATE SET status = :s`,
        { u, s: status },
      );
    }
    const ids = [desligada, soFaturas, soFixos, bloqueada, cancelada, leitura].map((c) => c.id);
    expect(await contasEntre(ids)).toEqual([
      { usuarioId: soFaturas.id, fuso: 'America/Noronha', faturas: true, fixos: false },
      { usuarioId: soFixos.id, fuso: 'America/Campo_Grande', faturas: false, fixos: true },
      { usuarioId: leitura.id, fuso: 'America/Campo_Grande', faturas: true, fixos: true },
    ]);
  });

  test('contas saem em lotes por id', async () => {
    const { pool, ler } = await montar();
    const a = await contaComLembretes(pool);
    const b = await contaComLembretes(pool);
    const lote = await ler((cx) => portas.contas(cx, a.id - 1, 1));
    expect(lote.map((c) => c.usuarioId)).toEqual([a.id]);
    expect((await ler((cx) => portas.contas(cx, a.id, 1))).map((c) => c.usuarioId)).toEqual([b.id]);
  });

  test('LEM CA-05: cartão inativo, meio que não é crédito e cartão sem uso desde a data ficam de fora', async () => {
    const { pool, ler } = await montar();
    const c = await contaComLembretes(pool);
    const usado = await c.cartao('Usado', 10, '2026-11-08');
    const parado = await c.cartao('Parado', 10, '2026-11-07');
    const nunca = await c.cartao('Nunca', 10, null);
    const inativo = await c.cartao('Inativo', 10, '2027-01-02', false);
    const cartoes = await ler((cx) => portas.cartoes(cx, c.id));
    const ids = cartoes.map((k) => k.id);
    expect(cartoes).toContainEqual({ id: usado, nome: 'Usado', diaVencimento: 10 });
    expect(ids).toContain(parado);
    expect(ids).not.toContain(inativo);
    expect(ids).not.toContain(c.debitoId);
    const usados = await ler((cx) => portas.cartoesUsadosDesde(cx, c.id, '2026-11-08'));
    expect([usados.has(usado), usados.has(parado), usados.has(nunca)]).toEqual([true, false, false]);
  });

  test('LEM CA-06: só o fixo de despesa, ativo e fora do cartão; a vigência acompanha', async () => {
    const { pool, ler } = await montar();
    const c = await contaComLembretes(pool);
    const credito = await c.cartao('C6', 10, null);
    const aluguel = await c.fixo('Aluguel', 10);
    const encerrado = await c.fixo('Curso', 11, { fim: '2026-12-01' });
    await c.fixo('Streaming', 10, { meioId: credito });
    await c.fixo('Pausado', 10, { ativa: false });
    await c.fixo('Salário', 10, { tipo: 'RECEITA' });
    const fixos = await ler((cx) => portas.fixos(cx, c.id));
    expect(fixos.map((f) => ({ ...f, inicio: `${f.inicio}`, fim: f.fim && `${f.fim}` }))).toEqual([
      { id: aluguel, nome: 'Aluguel', diaMes: 10, inicio: '2026-01', fim: null },
      { id: encerrado, nome: 'Curso', diaMes: 11, inicio: '2026-01', fim: '2026-12' },
    ]);
  });

  test('LEM CA-12: cada leitura só devolve o que é da conta pedida', async () => {
    const { pool, ler } = await montar();
    const montarConta = async (sufixo: string) => {
      const c = await contaComLembretes(pool);
      const cartao = await c.cartao(`Cartão ${sufixo}`, 10, '2027-01-02');
      await c.fatura(cartao, '2027-01-12');
      await c.fixo(`Fixo ${sufixo}`, 10);
      return { c, cartao };
    };
    const a = await montarConta('A');
    const b = await montarConta('B');
    for (const [eu, sufixo] of [
      [a, 'A'],
      [b, 'B'],
    ] as const) {
      const lido = await ler(async (cx) => ({
        cartoes: (await portas.cartoes(cx, eu.c.id)).map((k) => k.nome).filter((n) => n !== 'Crédito'),
        usados: [...(await portas.cartoesUsadosDesde(cx, eu.c.id, '2026-11-08'))],
        faturas: await portas.vencimentosImportados(cx, eu.c.id, '2027-01-01', '2027-01-31'),
        fixos: (await portas.fixos(cx, eu.c.id)).map((f) => f.nome),
        email: await portas.emailDaConta(cx, eu.c.id),
      }));
      expect(lido).toEqual({
        cartoes: [`Cartão ${sufixo}`],
        usados: [eu.cartao],
        faturas: [{ meioId: eu.cartao, venceEm: '2027-01-12' }],
        fixos: [`Fixo ${sufixo}`],
        email: eu.c.email,
      });
    }
  });

  test('vencimentosImportados: só com data lida e dentro do período, pontas incluídas', async () => {
    const { pool, ler } = await montar();
    const c = await contaComLembretes(pool);
    const m = await c.cartao('C6', 10, null);
    for (const v of ['2026-11-30', '2026-12-01', '2027-01-31', '2027-02-01', null]) {
      const cartao = v === '2026-12-01' || v === '2027-01-31' ? m : await c.cartao(`X ${v}`, 10, null);
      await c.fatura(cartao, v);
    }
    const lidos = await ler((cx) => portas.vencimentosImportados(cx, c.id, '2026-12-01', '2027-01-31'));
    expect(lidos.map((l) => l.venceEm).sort()).toEqual(['2026-12-01', '2027-01-31']);
  });

  test('RN-LEM-04: registrar duas vezes só devolve na primeira; a chave é a data do calendário', async () => {
    const { pool, ler } = await montar();
    const a = await contaComLembretes(pool);
    const b = await contaComLembretes(pool);
    const agora = new Date('2027-01-07T12:00:00Z');
    const v = (tipo: Vencimento['tipo'], referenteA: string, venceEm = referenteA): Vencimento => ({
      tipo,
      referenciaId: 1,
      nome: 'X',
      referenteA,
      venceEm,
    });
    const lote = [v('FATURA', '2027-01-10'), v('FIXO', '2027-01-10')];
    expect(await ler((cx) => portas.registrar(cx, a.id, lote, agora))).toEqual(lote);
    expect(await ler((cx) => portas.registrar(cx, a.id, lote, agora))).toEqual([]);
    const outraData = v('FATURA', '2027-01-10', '2027-01-12');
    const novo = v('FATURA', '2027-02-10');
    expect(await ler((cx) => portas.registrar(cx, a.id, [outraData, novo], agora))).toEqual([novo]);
    expect(await ler((cx) => portas.registrar(cx, a.id, [], agora))).toEqual([]);
    expect(await ler((cx) => portas.registrar(cx, b.id, lote, agora))).toEqual(lote);
  });
});
