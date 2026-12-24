import { describe, expect, test } from 'bun:test';
import type { CandidatoItemDto, ConferenciaDto, LancamentoDto, ListaFaturasDto } from '@extrato/shared';
import type { Conexao } from '../../../src/infra/postgres/conexao';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { criarModuloLedger } from '../../../src/modules/ledger/composicao';
import { criarConsultaCadastros } from '../../../src/modules/registry/application/consulta-cadastros';
import { criarRepositoriosRegistry } from '../../../src/modules/registry/infra/repositorios-postgres';
import type { DepsStatement } from '../../../src/modules/statement/application/deps';
import { ReprocessarFatura } from '../../../src/modules/statement/application/reprocessar-fatura';
import { ResolverItem } from '../../../src/modules/statement/application/resolver-item';
import { criarDepsStatement } from '../../../src/modules/statement/composicao';
import { formularioDaFatura, pdfDeFatura } from '../../support/fatura';
import { montarLedger } from '../../support/ledger-http';
import { consultar, executar } from '../../support/postgres';

const AGORA = '2026-12-20T15:00:00Z';
type Problema = { code: string; detail: string };
type Item = ConferenciaDto['itens'][number];
const corpo = async <T>(res: Response) => (await res.json()) as T;

/** Usuário com o meio "C6 crédito" (fechamento 31) e o relógio em 20/12/2026 (cenário da Task 7). */
async function montar() {
  const l = await montarLedger({ comCredito: false });
  l.relogio.definir(AGORA);
  const u = await l.novoUsuario('Conceição Conferência');
  const res = await u.pedir('POST', '/meios-pagamento', {
    nome: 'C6 crédito',
    tipo: 'CREDITO',
    diaFechamento: 31,
    diaVencimento: 7,
    emissor: 'C6',
  });
  expect(res.status).toBe(201);
  const credito = (await corpo<{ id: number }>(res)).id;

  async function lancar(
    estabelecimento: string,
    valor: number,
    data: string,
    extra: Record<string, unknown> = {},
  ): Promise<number> {
    const r = await u.pedir('POST', '/lancamentos', {
      valor,
      estabelecimento,
      data,
      meioPagamentoId: credito,
      responsavelId: u.titular,
      confirmarDuplicidade: true,
      ...extra,
    });
    expect(r.status).toBe(201);
    return (await corpo<{ id: number }>(r)).id;
  }
  async function importar(
    itens?: string[],
    total?: string,
    extra: Record<string, unknown> = {},
  ): Promise<ConferenciaDto> {
    const r = await u.pedir(
      'POST',
      '/faturas/importar',
      formularioDaFatura(pdfDeFatura(itens, total), { meioPagamentoId: credito, ...extra }),
    );
    expect(r.status).toBe(201);
    return corpo<ConferenciaDto>(r);
  }
  const patch = (faturaId: number, itemId: number, acao: Record<string, unknown>) =>
    u.pedir('PATCH', `/faturas/${faturaId}/itens/${itemId}`, acao);
  async function resolver(c: ConferenciaDto, descricao: string, acao: Record<string, unknown>) {
    const r = await patch(c.fatura.id, item(c, descricao).id, acao);
    expect(r.status).toBe(200);
    return corpo<ConferenciaDto>(r);
  }
  const lancamento = async (id: number) => corpo<LancamentoDto>(await u.pedir('GET', `/lancamentos/${id}`));
  const contar = (sql: string, binds: Record<string, unknown> = {}) => l.contar(sql, { u: u.u.id, ...binds });
  const lancamentos = () => contar('SELECT COUNT(*) AS n FROM lancamento WHERE usuario_id = :u');
  return { l, u, credito, lancar, importar, patch, resolver, lancamento, contar, lancamentos };
}

function item(c: ConferenciaDto, descricao: string, n = 0): Item {
  const achados = c.itens.filter((i) => i.descricao === descricao);
  const i = achados[n];
  if (!i) throw new Error(`item ${descricao} não encontrado`);
  return i;
}

async function esperarProblema(res: Response, status: number, code: string): Promise<Problema> {
  expect(res.status).toBe(status);
  const p = await corpo<Problema>(res);
  expect(p.code).toBe(code);
  return p;
}

/** Deps reais com `atualizarItens` embrulhado: grava e depois lança (RNF-20). */
function depsQueFalham(m: Awaited<ReturnType<typeof montar>>): DepsStatement<Conexao> {
  const cc = (cx: Conexao, u: number) => criarConsultaCadastros(criarRepositoriosRegistry(cx, u));
  const ledger = criarModuloLedger({ pool: m.l.pool, relogio: m.l.relogio, consultaCadastros: cc });
  const reais = criarDepsStatement({
    relogio: m.l.relogio,
    consultaCadastros: cc,
    lancamentoGateway: ledger.lancamentoGateway,
  });
  return {
    ...reais,
    faturas: (cx, u) => {
      const repo = reais.faturas(cx, u);
      return Object.assign(Object.create(Object.getPrototypeOf(repo)), repo, {
        atualizarItens: async (lote: Parameters<typeof repo.atualizarItens>[0]) => {
          await repo.atualizarItens(lote);
          throw new Error('falha simulada depois de atualizar os itens');
        },
      });
    },
  };
}

describe('conferência da fatura: resolver itens (HU-20, UC-11, RN-FAT-04..15)', () => {
  test('S-13 / RN-FAT-04: o total lançado da lista é o mesmo da conferência de cada fatura', async () => {
    const m = await montar();
    await m.lancar('Comper', 4590, '2026-12-15');
    await m.lancar('Drogaria', 1250, '2026-12-09');
    await m.lancar('Estorno Loja', 300, '2026-12-10', { tipo: 'ESTORNO' });
    const deOutra = await m.lancar('Food to Save', 2051, '2026-12-11');
    const novembro = await m.lancar('Padaria', 990, '2026-11-05');
    const dez = await m.importar();
    const nov = await m.importar(['05/11 PADARIA 9,90', '06/11 LIVRARIA 20,00'], '29,90', {
      competencia: '2026-11',
    });
    const lista = async () => {
      const { itens } = await corpo<ListaFaturasDto>(await m.u.pedir('GET', '/faturas'));
      return Object.fromEntries(itens.map((f) => [f.id, [f.totalLancado, f.diferenca]]));
    };
    const conferencias = async () => {
      const pares = [dez, nov].map(async (c) => {
        const { fatura } = await corpo<ConferenciaDto>(await m.u.pedir('GET', `/faturas/${c.fatura.id}`));
        return [fatura.id, [fatura.totalLancado, fatura.diferenca]] as [number, number[]];
      });
      return Object.fromEntries(await Promise.all(pares));
    };
    expect((await lista())[dez.fatura.id]?.[0]).toBe(4590 + 1250 - 300 + 2051);
    expect(await lista()).toEqual(await conferencias());

    // O lançamento de dezembro passa a estar vinculado a um item de novembro: sai do total de dezembro
    // e não entra no de novembro (a competência dele continua dezembro).
    const binds = { u: m.u.u.id, l: deOutra };
    await executar(
      m.l.pool,
      'UPDATE fatura_item SET lancamento_id = NULL WHERE usuario_id = :u AND lancamento_id = :l',
      binds,
    );
    await executar(m.l.pool, 'UPDATE fatura_item SET lancamento_id = :l WHERE usuario_id = :u AND id = :i', {
      ...binds,
      i: item(nov, 'LIVRARIA').id,
    });
    const depois = await lista();
    expect(depois[dez.fatura.id]?.[0]).toBe(4590 + 1250 - 300);
    expect(depois[nov.fatura.id]?.[0]).toBe((await m.lancamento(novembro)).valor);
    expect(depois).toEqual(await conferencias());
  });

  test('HU-20 #1 / RN-FAT-14: item PROVAVEL (lançamento a 6 dias) → CONFIRMAR → CONFERIDO e lançamento conferido', async () => {
    const m = await montar();
    const comper = await m.lancar('Comper', 4590, '2026-12-09');
    const c = await m.importar();
    expect(item(c, 'COMPER').status).toBe('PROVAVEL');
    expect(c.contagem.PROVAVEL).toBe(1);
    const d = await m.resolver(c, 'COMPER', { acao: 'CONFIRMAR' });
    expect(item(d, 'COMPER')).toMatchObject({ status: 'CONFERIDO', decisaoUsuario: true });
    expect(item(d, 'COMPER').lancamento).toMatchObject({ id: comper, conferido: true });
    expect(d.contagem.PROVAVEL).toBe(0);
    expect((await m.lancamento(comper)).conferido).toBe(true);
    // Repetir CONFIRMAR não faz nada.
    expect(await m.resolver(c, 'COMPER', { acao: 'CONFIRMAR' })).toEqual(d);
  });

  test('HU-20 #2 / RN-FAT-11: SO_NA_FATURA → CRIAR_LANCAMENTO cria DESPESA conferida; reenviar não duplica', async () => {
    const m = await montar();
    const c = await m.importar();
    expect(item(c, 'FOOD TO SAVE').status).toBe('SO_NA_FATURA');
    const antes = await m.lancamentos();
    const d = await m.resolver(c, 'FOOD TO SAVE', { acao: 'CRIAR_LANCAMENTO', responsavelId: m.u.titular });
    const food = item(d, 'FOOD TO SAVE');
    expect(food.status).toBe('CONFERIDO');
    const novo = await m.lancamento(food.lancamento?.id as number);
    expect(novo).toMatchObject({
      tipo: 'DESPESA',
      valor: 2051,
      data: '2026-12-11',
      competencia: '2026-12',
      conferido: true,
      estabelecimento: 'FOOD TO SAVE',
    });
    expect(d.fatura.totalLancado).toBe(c.fatura.totalLancado + 2051);
    expect(await m.lancamentos()).toBe(antes + 1);

    // Review Focus 4: o mesmo PATCH de novo devolve o estado atual, sem outro lançamento.
    const e = await m.resolver(c, 'FOOD TO SAVE', { acao: 'CRIAR_LANCAMENTO', responsavelId: m.u.titular });
    expect(e).toEqual(d);
    expect(await m.lancamentos()).toBe(antes + 1);
  });

  test('HU-20 #3: DIVERGENTE → AJUSTAR VALOR → lançamento recebe 1250 e o item fica CONFERIDO', async () => {
    const m = await montar();
    const drogaria = await m.lancar('Drogaria', 750, '2026-12-09');
    const c = await m.importar();
    expect(item(c, 'DROGARIA').status).toBe('DIVERGENTE');
    const d = await m.resolver(c, 'DROGARIA', { acao: 'AJUSTAR', campos: ['VALOR'] });
    expect(item(d, 'DROGARIA').status).toBe('CONFERIDO');
    expect(await m.lancamento(drogaria)).toMatchObject({
      valor: 1250,
      conferido: true,
      competencia: '2026-12',
    });
    expect(d.fatura.diferenca).toBe(c.fatura.diferenca - 500);
  });

  test('HU-20 #4: IGNORAR com nota sai das pendências; DESFAZER volta a SO_NA_FATURA sem nota', async () => {
    const m = await montar();
    const c = await m.importar();
    const d = await m.resolver(c, 'FOOD TO SAVE', { acao: 'IGNORAR', nota: 'Não é minha' });
    expect(item(d, 'FOOD TO SAVE')).toMatchObject({
      status: 'IGNORADO',
      nota: 'Não é minha',
      decisaoUsuario: true,
    });
    expect(d.fatura.pendencias).toBe(c.fatura.pendencias - 1);
    // Repetir IGNORAR não faz nada.
    expect(await m.resolver(c, 'FOOD TO SAVE', { acao: 'IGNORAR', nota: 'Outra' })).toEqual(d);
    const e = await m.resolver(c, 'FOOD TO SAVE', { acao: 'DESFAZER' });
    expect(item(e, 'FOOD TO SAVE')).toMatchObject({
      status: 'SO_NA_FATURA',
      nota: null,
      decisaoUsuario: false,
    });
    expect(e.fatura.pendencias).toBe(c.fatura.pendencias);
  });

  test('DESFAZER de um CONFERIDO solta e desmarca o lançamento, sem apagá-lo, e recasa sem ele', async () => {
    const m = await montar();
    const c = await m.importar();
    const d = await m.resolver(c, 'FOOD TO SAVE', { acao: 'CRIAR_LANCAMENTO', responsavelId: m.u.titular });
    const criado = item(d, 'FOOD TO SAVE').lancamento?.id as number;
    const e = await m.resolver(c, 'FOOD TO SAVE', { acao: 'DESFAZER' });
    // Sem aquele lançamento não há candidato: volta a SO_NA_FATURA; o lançamento fica e aparece em "não apareceu".
    expect(item(e, 'FOOD TO SAVE')).toMatchObject({ status: 'SO_NA_FATURA', lancamento: null });
    expect(await m.lancamento(criado)).toMatchObject({ valor: 2051, conferido: false });
    expect(e.naoApareceram.map((x) => x.id)).toEqual([criado]);
  });

  test('HU-20 #5: VINCULAR a lançamento livre → CONFERIDO; já vinculado → 409; Conta própria → 422', async () => {
    const m = await montar();
    const comper = await m.lancar('Comper', 4590, '2026-12-15');
    const c = await m.importar();
    const livre = await m.lancar('Mercado do bairro', 2051, '2026-12-28');
    const proprio = await m.lancar('Padaria', 2051, '2026-12-11', { meioPagamentoId: m.u.contaPropria });
    const food = item(c, 'FOOD TO SAVE');

    await esperarProblema(
      await m.patch(c.fatura.id, food.id, { acao: 'VINCULAR', lancamentoId: comper }),
      409,
      'LANCAMENTO_JA_VINCULADO',
    );
    const p = await esperarProblema(
      await m.patch(c.fatura.id, food.id, { acao: 'VINCULAR', lancamentoId: proprio }),
      422,
      'LANCAMENTO_INCOMPATIVEL',
    );
    expect(p.detail).toBe('Escolha um lançamento deste cartão, desta fatura e do mesmo tipo.');

    const d = await m.resolver(c, 'FOOD TO SAVE', { acao: 'VINCULAR', lancamentoId: livre });
    expect(item(d, 'FOOD TO SAVE')).toMatchObject({ status: 'CONFERIDO', decisaoUsuario: true });
    expect(item(d, 'FOOD TO SAVE').lancamento?.id).toBe(livre);
    expect((await m.lancamento(livre)).conferido).toBe(true);
  });

  test('VINCULAR com valor diferente → DIVERGENTE (sem marcar conferido); de outra competência → 422', async () => {
    const m = await montar();
    const c = await m.importar();
    const outro = await m.lancar('Outro', 2000, '2026-12-28');
    const janeiro = await m.lancar('Janeiro', 2051, '2026-12-28', { competencia: '2027-01' });
    const d = await m.resolver(c, 'FOOD TO SAVE', { acao: 'VINCULAR', lancamentoId: outro });
    expect(item(d, 'FOOD TO SAVE')).toMatchObject({ status: 'DIVERGENTE', diferencaValor: 51 });
    expect((await m.lancamento(outro)).conferido).toBe(false);
    await esperarProblema(
      await m.patch(c.fatura.id, item(c, 'DROGARIA').id, { acao: 'VINCULAR', lancamentoId: janeiro }),
      422,
      'LANCAMENTO_INCOMPATIVEL',
    );
  });

  test('HU-20 #6: DUPLICADO → compra repetida válida cria e confere; cobrança duplicada ignora com nota', async () => {
    const m = await montar();
    const c = await m.importar(
      ['05/12 PADARIA 10,00', '05/12 PADARIA 10,00', '05/12 PADARIA 10,00'],
      '30,00',
    );
    expect(c.itens.map((i) => i.status)).toEqual(['SO_NA_FATURA', 'DUPLICADO', 'DUPLICADO']);
    const segundo = item(c, 'PADARIA', 1).id;
    const terceiro = item(c, 'PADARIA', 2).id;
    const r1 = await m.patch(c.fatura.id, segundo, { acao: 'CRIAR_LANCAMENTO', responsavelId: m.u.titular });
    expect(r1.status).toBe(200);
    const d = await corpo<ConferenciaDto>(r1);
    const criado = d.itens.find((i) => i.id === segundo) as Item;
    expect(criado.status).toBe('CONFERIDO');
    expect(criado.lancamento).toMatchObject({ valor: 1000, conferido: true });
    const r2 = await m.patch(c.fatura.id, terceiro, { acao: 'IGNORAR', nota: 'Cobrança duplicada' });
    const e = await corpo<ConferenciaDto>(r2);
    expect(e.itens.find((i) => i.id === terceiro)).toMatchObject({
      status: 'IGNORADO',
      nota: 'Cobrança duplicada',
    });

    // Substituir a fatura desmarca todo lançamento ligado a item e conferido (inclusive o criado no DUPLICADO).
    await m.importar(['06/12 OUTRA COISA 99,00'], '99,00', { substituir: true });
    expect((await m.lancamento(criado.lancamento?.id as number)).conferido).toBe(false);
  });

  test('RN-FAT-14: substituição não desmarca o conferido de lançamento ligado a item não CONFERIDO (removerItens)', async () => {
    const m = await montar();
    const c = await m.importar();
    const outro = await m.lancar('Outro', 2000, '2026-12-28');
    await m.resolver(c, 'FOOD TO SAVE', { acao: 'VINCULAR', lancamentoId: outro });
    await consultar(m.l.pool, 'UPDATE lancamento SET conferido = true WHERE id = :id', { id: outro });
    expect((await m.lancamento(outro)).conferido).toBe(true);
    await m.importar(['06/12 OUTRA COISA 99,00'], '99,00', { substituir: true });
    // Item DIVERGENTE não marcou o lançamento; o conferido veio de outro lugar e fica.
    expect((await m.lancamento(outro)).conferido).toBe(true);
  });

  test('HU-21 #1: lançamento do C6 em 12/2026 sem item aparece em naoApareceram; o de 01/2027 não', async () => {
    const m = await montar();
    const dezembro = await m.lancar('Loja de dezembro', 3333, '2026-12-18');
    const janeiro = await m.lancar('Loja de janeiro', 4444, '2026-12-18', { competencia: '2027-01' });
    const c = await m.importar();
    expect(c.naoApareceram.map((x) => x.id)).toEqual([dezembro]);
    expect(c.naoApareceram.map((x) => x.id)).not.toContain(janeiro);
  });

  test('candidatos do item: livres do cartão e competência, tipo compatível, por |Δvalor| e Δdias', async () => {
    const m = await montar();
    await m.lancar('Comper', 4590, '2026-12-15');
    const drogaria = await m.lancar('Drogaria', 750, '2026-12-09');
    const c = await m.importar();
    const farmacia = await m.lancar('Farmácia', 1200, '2026-12-20');
    const igualLonge = await m.lancar('Qualquer', 1250, '2026-12-01');
    const igualPerto = await m.lancar('Outra', 1250, '2026-12-10');
    await m.lancar('Estorno', 1250, '2026-12-09', { tipo: 'ESTORNO' });
    await m.lancar('Proprio', 1250, '2026-12-09', { meioPagamentoId: m.u.contaPropria });
    await m.lancar('Janeiro', 1250, '2026-12-09', { competencia: '2027-01' });
    const r = await m.u.pedir('GET', `/faturas/${c.fatura.id}/itens/${item(c, 'DROGARIA').id}/candidatos`);
    expect(r.status).toBe(200);
    const { itens } = await corpo<{ itens: CandidatoItemDto[] }>(r);
    // O Comper está vinculado a outro item; o Drogaria é o do próprio item.
    expect(itens.map((x) => [x.id, x.diferencaDias])).toEqual([
      [igualPerto, 1],
      [igualLonge, 8],
      [farmacia, 11],
      [drogaria, 0],
    ]);
    expect(itens[0]).toMatchObject({
      estabelecimento: 'Outra',
      valor: 1250,
      tipo: 'DESPESA',
      conferido: false,
    });
  });

  test('RF-FAT-13: reprocessar casa o lançamento incluído depois; item IGNORADO por decisão continua', async () => {
    const m = await montar();
    await m.lancar('Comper', 4590, '2026-12-15');
    await m.lancar('Drogaria', 750, '2026-12-09');
    const c = await m.importar();
    await m.resolver(c, 'DROGARIA', { acao: 'IGNORAR', nota: null });
    const food = await m.lancar('Food to save', 2051, '2026-12-11');
    const r = await m.u.pedir('POST', `/faturas/${c.fatura.id}/reprocessar`);
    expect(r.status).toBe(200);
    const d = await corpo<ConferenciaDto>(r);
    expect(item(d, 'FOOD TO SAVE')).toMatchObject({ status: 'CONFERIDO', decisaoUsuario: false });
    expect(item(d, 'FOOD TO SAVE').lancamento?.id).toBe(food);
    expect(item(d, 'DROGARIA')).toMatchObject({ status: 'IGNORADO', decisaoUsuario: true });
    expect(item(d, 'COMPER').status).toBe('CONFERIDO');
    expect(item(d, 'PAGAMENTO RECEBIDO').status).toBe('IGNORADO');
    expect((await m.lancamento(food)).conferido).toBe(true);
  });

  test('reprocessar desmarca o conferido que deixou de casar (item sem decisão)', async () => {
    const m = await montar();
    const comper = await m.lancar('Comper', 4590, '2026-12-15');
    const c = await m.importar();
    expect((await m.lancamento(comper)).conferido).toBe(true);
    // O lançamento muda de competência por fora (SQL): sai do universo da fatura.
    await consultar(
      m.l.pool,
      `UPDATE lancamento SET competencia = DATE '2027-01-01', competencia_manual = true WHERE id = :id`,
      { id: comper },
    );
    const d = await corpo<ConferenciaDto>(await m.u.pedir('POST', `/faturas/${c.fatura.id}/reprocessar`));
    expect(item(d, 'COMPER').status).toBe('SO_NA_FATURA');
    expect(await m.l.contar('SELECT conferido AS n FROM lancamento WHERE id = :id', { id: comper })).toBe(0);
  });

  test('ação inválida para o estado → 409; item de outra fatura do mesmo usuário → 404; fatura fechada → 409', async () => {
    const m = await montar();
    const c = await m.importar();
    const food = item(c, 'FOOD TO SAVE');
    const p = await esperarProblema(
      await m.patch(c.fatura.id, food.id, { acao: 'CONFIRMAR' }),
      409,
      'ACAO_INVALIDA_PARA_ITEM',
    );
    expect(p.detail).toBe('Esta ação não vale para o item neste estado.');

    const outra = await m.importar(['05/01 OUTRA LOJA 10,00'], '10,00', { competencia: '2027-01' });
    const alheio = (outra.itens[0] as Item).id;
    await esperarProblema(
      await m.patch(c.fatura.id, alheio, { acao: 'IGNORAR' }),
      404,
      'RECURSO_NAO_ENCONTRADO',
    );
    await esperarProblema(
      await m.u.pedir('GET', `/faturas/${c.fatura.id}/itens/${alheio}/candidatos`),
      404,
      'RECURSO_NAO_ENCONTRADO',
    );
    await esperarProblema(await m.patch(c.fatura.id, food.id, { acao: 'APAGAR' }), 400, 'ENTRADA_INVALIDA');

    await consultar(m.l.pool, `UPDATE fatura SET status = 'FECHADA', fechada_em = now() WHERE id = :id`, {
      id: c.fatura.id,
    });
    await esperarProblema(await m.patch(c.fatura.id, food.id, { acao: 'IGNORAR' }), 409, 'FATURA_JA_FECHADA');
    await esperarProblema(
      await m.u.pedir('POST', `/faturas/${c.fatura.id}/reprocessar`),
      409,
      'FATURA_JA_FECHADA',
    );
  });

  test('Review Focus 4: dois CRIAR_LANCAMENTO simultâneos no mesmo item → um lançamento só, duas 200', async () => {
    const m = await montar();
    const c = await m.importar();
    const antes = await m.lancamentos();
    const acao = { acao: 'CRIAR_LANCAMENTO', responsavelId: m.u.titular };
    const food = item(c, 'FOOD TO SAVE').id;
    const [r1, r2] = await Promise.all([m.patch(c.fatura.id, food, acao), m.patch(c.fatura.id, food, acao)]);
    expect([r1?.status, r2?.status]).toEqual([200, 200]);
    expect(await m.lancamentos()).toBe(antes + 1);
  });

  test('RNF-20: falha depois de criar o lançamento desfaz tudo (nenhum lançamento novo, item SO_NA_FATURA)', async () => {
    const m = await montar();
    const c = await m.importar();
    const antes = await m.lancamentos();
    const caso = new ResolverItem(new UnitOfWorkPostgres(m.l.pool), depsQueFalham(m));
    await expect(
      caso.rodar(
        {
          faturaId: c.fatura.id,
          itemId: item(c, 'FOOD TO SAVE').id,
          acao: {
            acao: 'CRIAR_LANCAMENTO',
            responsavelId: m.u.titular,
            categoriaId: null,
            observacao: null,
          },
        },
        { usuarioId: m.u.u.id, papel: 'USER', requestId: 'teste-rollback' },
      ),
    ).rejects.toThrow('falha simulada');
    expect(await m.lancamentos()).toBe(antes);
    const lida = await corpo<ConferenciaDto>(await m.u.pedir('GET', `/faturas/${c.fatura.id}`));
    expect(item(lida, 'FOOD TO SAVE').status).toBe('SO_NA_FATURA');
  });

  test('RNF-20: falha no reprocessamento desfaz tudo (nenhum conferido muda)', async () => {
    const m = await montar();
    const comper = await m.lancar('Comper', 4590, '2026-12-15');
    const c = await m.importar();
    const food = await m.lancar('Food to save', 2051, '2026-12-11');
    await consultar(
      m.l.pool,
      `UPDATE lancamento SET competencia = DATE '2027-01-01', competencia_manual = true WHERE id = :id`,
      { id: comper },
    );
    const caso = new ReprocessarFatura(new UnitOfWorkPostgres(m.l.pool), depsQueFalham(m));
    await expect(
      caso.rodar(
        { faturaId: c.fatura.id },
        { usuarioId: m.u.u.id, papel: 'USER', requestId: 'teste-rollback' },
      ),
    ).rejects.toThrow('falha simulada');
    expect(await m.l.contar('SELECT conferido AS n FROM lancamento WHERE id = :id', { id: comper })).toBe(1);
    expect(await m.l.contar('SELECT conferido AS n FROM lancamento WHERE id = :id', { id: food })).toBe(0);
    const lida = await corpo<ConferenciaDto>(await m.u.pedir('GET', `/faturas/${c.fatura.id}`));
    expect(item(lida, 'FOOD TO SAVE').status).toBe('SO_NA_FATURA');
    expect(item(lida, 'COMPER').status).toBe('CONFERIDO');
  });

  test('RN-FAT-13, RN-LAN-01/02: créditos rotulados como anuidade/IOF/juros são ESTORNO e criam ESTORNO', async () => {
    const m = await montar();
    const c = await m.importar(
      [
        '15/12 COMPER 45,90',
        '16/12 ESTORNO ANUIDADE -39,90',
        '16/12 CRED IOF -1,23',
        '17/12 ESTORNO DE JUROS -12,00',
      ],
      '-7,23',
    );
    for (const d of ['ESTORNO ANUIDADE', 'CRED IOF', 'ESTORNO DE JUROS']) {
      expect(item(c, d)).toMatchObject({ categoria: 'ESTORNO', status: 'SO_NA_FATURA' });
    }
    // Uma DESPESA de mesmo valor não é candidata; um ESTORNO é.
    const despesa = await m.lancar('Cred IOF', 123, '2026-12-16');
    const estorno = await m.lancar('Cred IOF', 123, '2026-12-16', { tipo: 'ESTORNO' });
    const { itens: cs } = await corpo<{ itens: CandidatoItemDto[] }>(
      await m.u.pedir('GET', `/faturas/${c.fatura.id}/itens/${item(c, 'CRED IOF').id}/candidatos`),
    );
    expect(cs.map((x) => x.id)).toContain(estorno);
    expect(cs.map((x) => x.id)).not.toContain(despesa);
    const d = await m.resolver(c, 'ESTORNO ANUIDADE', {
      acao: 'CRIAR_LANCAMENTO',
      responsavelId: m.u.titular,
    });
    const criado = item(d, 'ESTORNO ANUIDADE').lancamento;
    expect(criado).toMatchObject({ tipo: 'ESTORNO', valor: 3990 });
    expect((await m.lancamento(criado?.id as number)).tipo).toBe('ESTORNO');
  });

  test('RN-FAT-10: A e B idênticos, IGNORAR A, reprocessar → B continua DUPLICADO; LOJA 1/3 e 2/3 não', async () => {
    const m = await montar();
    const c = await m.importar(
      ['15/12 IFOOD 45,90', '15/12 IFOOD 45,90', '16/12 LOJA 01/03 30,00', '16/12 LOJA 02/03 30,00'],
      '151,80',
    );
    expect(item(c, 'IFOOD', 1).status).toBe('DUPLICADO');
    expect(item(c, 'LOJA 01/03').status).toBe('SO_NA_FATURA');
    expect(item(c, 'LOJA 02/03').status).toBe('SO_NA_FATURA');
    const d = await m.resolver(c, 'IFOOD', { acao: 'IGNORAR', nota: null });
    expect(item(d, 'IFOOD', 1).status).toBe('DUPLICADO');
    const r = await m.u.pedir('POST', `/faturas/${c.fatura.id}/reprocessar`);
    expect(r.status).toBe(200);
    const e = await corpo<ConferenciaDto>(r);
    expect(item(e, 'IFOOD', 0).status).toBe('IGNORADO');
    expect(item(e, 'IFOOD', 1).status).toBe('DUPLICADO');
    // DESFAZER no primeiro: o segundo continua duplicado e o primeiro volta ao casamento.
    const f = await m.resolver(e, 'IFOOD', { acao: 'DESFAZER' });
    expect(item(f, 'IFOOD', 0).status).toBe('SO_NA_FATURA');
    expect(item(f, 'IFOOD', 1).status).toBe('DUPLICADO');
  });

  test('Review Focus 4: VINCULAR × PUT do lançamento ainda livre terminam coerentes (FOR UPDATE OF l)', async () => {
    for (let rodada = 0; rodada < 3; rodada++) {
      const m = await montar();
      const c = await m.importar();
      const livre = await m.lancar('Food to save', 2051, '2026-12-11');
      // Lançado depois da importação: o item está SO_NA_FATURA e o lançamento, livre.
      const foodId = item(c, 'FOOD TO SAVE').id;
      const [put, vinc] = await Promise.all([
        m.u.pedir('PUT', `/lancamentos/${livre}`, {
          valor: 3000,
          estabelecimento: 'Food to save',
          data: '2026-12-11',
          meioPagamentoId: m.credito,
          responsavelId: m.u.titular,
          confirmarConferido: true,
          confirmarDuplicidade: true,
        }),
        m.patch(c.fatura.id, foodId, { acao: 'VINCULAR', lancamentoId: livre }),
      ]);
      expect(put.status).toBe(200);
      expect(vinc.status).toBe(200);
      const final = await corpo<ConferenciaDto>(await m.u.pedir('GET', `/faturas/${c.fatura.id}`));
      const food = item(final, 'FOOD TO SAVE');
      const l = await m.lancamento(livre);
      if (food.lancamento?.id === livre) {
        // Vínculo sobreviveu: foi feito depois do PUT e reflete o valor atual.
        expect(l.valor).toBe(3000);
        expect(food.status).toBe('DIVERGENTE');
      } else {
        // PUT depois do VINCULAR: desvinculou (RN-LAN-08).
        expect(food.status).toBe('SO_NA_FATURA');
        expect(l.conferido).toBe(false);
      }
    }
  });
});

describe('T2-O3 #10: conferência com lançamento dividido (RN-DIV-04)', () => {
  test('T2-O3 #10 CA-D11: o casamento segue 1:1 e o ajuste de valor reescala a divisão', async () => {
    const m = await montar();
    const mae = (await corpo<{ id: number }>(await m.u.pedir('POST', '/responsaveis', { nome: 'Mãe' }))).id;
    const drogaria = await m.lancar('Drogaria', 750, '2026-12-09', {
      divisao: [
        { responsavelId: m.u.titular, valor: 450 },
        { responsavelId: mae, valor: 300 },
      ],
    });
    const c = await m.importar();
    expect(item(c, 'DROGARIA').status).toBe('DIVERGENTE');
    const d = await m.resolver(c, 'DROGARIA', { acao: 'AJUSTAR', campos: ['VALOR'] });
    expect(item(d, 'DROGARIA').status).toBe('CONFERIDO');
    const l = await m.lancamento(drogaria);
    expect(l).toMatchObject({ valor: 1250, conferido: true });
    expect(l.divisao.map((p) => p.valor)).toEqual([750, 500]);
    expect(l.divisao.reduce((s, p) => s + p.valor, 0)).toBe(1250);
    // Um só lançamento casado: o total do mês não dobra por causa das partes.
    expect(await m.lancamentos()).toBe(1);
  });
});
