import { describe, expect, test } from 'bun:test';
import type { ResumoMesDto } from '@extrato/shared';
import * as fc from 'fast-check';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { ConsultaResumoPostgres } from '../../../src/modules/budget/infra/consulta-resumo-postgres';
import { Competencia, ok } from '../../../src/shared-kernel';
import { montarLedger } from '../../support/ledger-http';

type Ledger = Awaited<ReturnType<typeof montarLedger>>;
type Item = { id: number };

const corpo = async <T>(res: Response) => (await res.json()) as T;

async function resumo(l: Ledger, query = '?competencia=2026-12'): Promise<ResumoMesDto> {
  const res = await l.pedir('GET', `/mes/resumo${query}`);
  expect(res.status).toBe(200);
  return corpo<ResumoMesDto>(res);
}

let seq = 0;
async function lancar(l: Ledger, dados: Record<string, unknown>): Promise<number> {
  seq += 1;
  const res = await l.pedir('POST', '/lancamentos', {
    estabelecimento: `Resumo ${seq}`,
    data: '2026-12-05',
    competencia: '2026-12',
    meioPagamentoId: l.contaPropria,
    responsavelId: l.titular,
    ...dados,
  });
  expect(res.status).toBe(201);
  return (await corpo<Item>(res)).id;
}

async function preferencias(l: Ledger, mudanca: Record<string, unknown>): Promise<void> {
  const atual = await corpo<Record<string, unknown>>(await l.pedir('GET', '/preferencias'));
  expect((await l.pedir('PUT', '/preferencias', { ...atual, ...mudanca })).status).toBe(200);
}

async function criarMae(l: Ledger): Promise<number> {
  const res = await l.pedir('POST', '/responsaveis', { nome: 'Mãe' });
  expect(res.status).toBe(201);
  return (await corpo<Item>(res)).id;
}

const grupo = (r: ResumoMesDto, g: string) => r.orcamento?.grupos.find((x) => x.grupo === g);

describe('GET /mes/resumo (HU-16, HU-17, UC-09, UC-15)', () => {
  test('HU-16 #4 / RN-ARE-04: despesa da Mãe fica fora do saldo e do 50/30/20 e entra em "a receber"', async () => {
    const l = await montarLedger();
    const mae = await criarMae(l);
    await preferencias(l, { modoOrcamento: true });
    await lancar(l, { valor: 10000, responsavelId: mae, meioPagamentoId: l.credito, categoriaId: l.mercado });
    await lancar(l, { valor: 5000, categoriaId: l.mercado });

    const r = await resumo(l);
    expect(r.despesas).toBe(5000);
    expect(r.aReceber).toBe(10000);
    expect(r.porResponsavel).toEqual([
      { id: mae, nome: 'Mãe', titular: false, total: 10000 },
      { id: l.titular, nome: 'Ana Ledger', titular: true, total: 5000 },
    ]);
    expect(grupo(r, 'NECESSIDADES')?.consumo).toBe(5000);

    await preferencias(l, { incluirTerceirosNoSaldo: true });
    const comTerceiros = await resumo(l);
    expect(comTerceiros.despesas).toBe(15000);
    expect(grupo(comTerceiros, 'NECESSIDADES')?.consumo).toBe(15000);
    expect(comTerceiros.aReceber).toBe(10000);
  });

  test('HU-16 / S-04 / RN-ARE-02: "a receber" é a soma dos saldos positivos, de todas as competências', async () => {
    const l = await montarLedger();
    const mae = await criarMae(l);
    const tia = (await corpo<Item>(await l.pedir('POST', '/responsaveis', { nome: 'Tia' }))).id;
    await lancar(l, { valor: 10000, responsavelId: mae, meioPagamentoId: l.credito });
    await lancar(l, {
      valor: 4000,
      responsavelId: mae,
      meioPagamentoId: l.credito,
      data: '2026-10-05',
      competencia: '2026-10',
    });
    await lancar(l, { valor: 1000, responsavelId: tia, meioPagamentoId: l.credito });
    const acerto = (id: number, valor: number, sentido: string) =>
      l.pedir('POST', `/a-receber/${id}/acertos`, { valor, data: '2026-12-05', sentido });
    expect((await acerto(mae, 3000, 'RECEBIDO')).status).toBe(201);
    expect((await acerto(tia, 1500, 'RECEBIDO')).status).toBe(201);

    for (const q of ['?competencia=2026-12', '?competencia=2026-10', '?competencia=2027-03']) {
      expect((await resumo(l, q)).aReceber).toBe(11000);
    }
  });

  test('RN-RES-03/04: paga com a reserva entra por categoria/responsável e não em despesas; aporte reduz o saldo e conta em POUPANCA_DIVIDAS', async () => {
    const l = await montarLedger();
    await preferencias(l, { modoOrcamento: true });
    await lancar(l, { tipo: 'RECEITA', valor: 100000 });
    await lancar(l, { valor: 3000, categoriaId: l.restaurantes, pagoComReserva: true });
    await lancar(l, { tipo: 'APORTE_RESERVA', valor: 20000, meioPagamentoId: null });

    const r = await resumo(l);
    expect(r).toMatchObject({ receitas: 100000, despesas: 0, aportes: 20000, saldo: 80000 });
    expect(r.porCategoria).toEqual([{ id: l.restaurantes, nome: 'Restaurantes', total: 3000 }]);
    expect(r.porResponsavel).toEqual([{ id: l.titular, nome: 'Ana Ledger', titular: true, total: 3000 }]);
    expect(grupo(r, 'POUPANCA_DIVIDAS')).toMatchObject({
      consumo: 20000,
      limite: 20000,
      situacao: 'ATENCAO',
    });
    expect(grupo(r, 'DESEJOS')?.consumo).toBe(0);
    expect(r.orcamento?.naoClassificado).toBe(0);
  });

  test('RN-MES-02/05/06: parcela e fixo gerado são fixos; porMeio do C6 inclui a Mãe e abate estornos', async () => {
    const l = await montarLedger();
    const mae = await criarMae(l);
    const parc = await l.pedir('POST', '/parcelamentos', {
      estabelecimento: 'Geladeira',
      valorParcela: 10000,
      totalParcelas: 2,
      dataCompra: '2026-12-01',
      meioPagamentoId: l.contaPropria,
      responsavelId: l.titular,
    });
    expect(parc.status).toBe(201);
    const fixo = await l.pedir('POST', '/recorrencias', {
      descricao: 'Internet',
      valorPadrao: 9990,
      diaMes: 10,
      meioPagamentoId: l.contaPropria,
      responsavelId: l.titular,
      inicioCompetencia: '2026-12',
    });
    expect(fixo.status).toBe(201);
    expect((await l.pedir('POST', '/recorrencias/geracao', { competencia: '2026-12' })).status).toBe(200);
    await lancar(l, { valor: 5000, meioPagamentoId: l.credito });
    await lancar(l, { valor: 7000, meioPagamentoId: l.credito, responsavelId: mae });
    await lancar(l, { tipo: 'ESTORNO', valor: 2000, meioPagamentoId: l.credito });
    await lancar(l, { valor: 7000, data: '2026-12-20' });

    const r = await resumo(l);
    expect(r).toMatchObject({
      periodo: 'ATUAL',
      fixos: 19990,
      variaveis: 10000,
      despesas: 29990,
      // hoje = 2026-12-07: (5000 − 2000) ÷ 7 = 428,57 → 429; 19990 + round(3000 × 31 ÷ 7) = 19990 + 13286
      gastoPorDia: 429,
      projecao: 33276,
      aReceber: 7000,
    });
    expect(r.porMeio).toEqual([
      { id: l.contaPropria, nome: 'Conta própria (Pix/débito)', tipo: 'DEBITO', total: 26990 },
      { id: l.credito, nome: 'C6 crédito', tipo: 'CREDITO', total: 10000 },
    ]);
  });

  test('HU-17 #4 / RN-ORC-05: sem categoria e categoria sem grupo vão para "Não classificado"', async () => {
    const l = await montarLedger();
    await preferencias(l, { modoOrcamento: true });
    const cat = await l.pedir('POST', '/categorias', { nome: 'Pets', grupoOrcamento: null });
    const pets = (await corpo<Item>(cat)).id;
    await lancar(l, { tipo: 'RECEITA', valor: 100000 });
    await lancar(l, { valor: 4000, categoriaId: pets });
    await lancar(l, { valor: 1000 });
    await lancar(l, { valor: 2000, categoriaId: l.mercado });

    const r = await resumo(l);
    expect(r.orcamento?.naoClassificado).toBe(5000);
    expect(r.orcamento?.grupos.map((g) => [g.grupo, g.consumo])).toEqual([
      ['NECESSIDADES', 2000],
      ['DESEJOS', 0],
      ['POUPANCA_DIVIDAS', 0],
    ]);
    expect(r.porCategoria).toEqual([
      { id: pets, nome: 'Pets', total: 4000 },
      { id: l.mercado, nome: 'Mercado', total: 2000 },
      { id: null, nome: null, total: 1000 },
    ]);
  });

  test('HU-14 #1 / RN-LAN-06: fixos pendentes antes e depois de gerar; pendentes de classificação de todos os meses', async () => {
    const l = await montarLedger();
    for (const descricao of ['Internet', 'Academia']) {
      const res = await l.pedir('POST', '/recorrencias', {
        descricao,
        valorPadrao: 9990,
        diaMes: 10,
        meioPagamentoId: l.contaPropria,
        responsavelId: l.titular,
        inicioCompetencia: '2026-12',
      });
      expect(res.status).toBe(201);
    }
    await lancar(l, { valor: 1000, data: '2026-11-05', competencia: '2026-11' });
    await lancar(l, { valor: 1000 });
    await lancar(l, { valor: 1000, categoriaId: l.mercado });

    const antes = await resumo(l);
    expect(antes.fixosPendentes).toBe(2);
    expect(antes.pendentesClassificacao).toBe(2);
    expect((await resumo(l, '?competencia=2026-11')).fixosPendentes).toBe(0);

    expect((await l.pedir('POST', '/recorrencias/geracao', { competencia: '2026-12' })).status).toBe(200);
    const depois = await resumo(l);
    expect(depois.fixosPendentes).toBe(0);
    expect(depois.pendentesClassificacao).toBe(4);
  });

  test('sem query usa a competência de hoje no fuso do usuário; modo desligado não traz grupos (D-03, RN-ORC-01)', async () => {
    const base = await montarLedger({ comCredito: false });
    // 02:00 UTC de 01/01 ainda é 31/12 em America/Campo_Grande (token emitido já nesse instante).
    base.relogio.definir('2027-01-01T02:00:00Z');
    const l = { ...base, ...(await base.novoUsuario('Bia Fuso')) };
    await lancar(l, { valor: 31000, categoriaId: l.mercado });
    const res = await l.pedir('GET', '/mes/resumo');
    expect(res.status).toBe(200);
    const texto = await res.text();
    expect(texto).not.toContain('NECESSIDADES');
    const r = JSON.parse(texto) as ResumoMesDto;
    expect(r).toMatchObject({
      competencia: '2026-12',
      periodo: 'ATUAL',
      despesas: 31000,
      gastoPorDia: 1000,
      projecao: 31000,
      orcamento: null,
    });
    const passado = await resumo(l, '?competencia=2026-11');
    expect(passado).toMatchObject({ periodo: 'PASSADO', despesas: 0, gastoPorDia: 0, projecao: null });
    const futuro = await resumo(l, '?competencia=2027-01');
    expect(futuro).toMatchObject({ periodo: 'FUTURO', gastoPorDia: null, projecao: null });
  });

  test('revisão final #5 / RN-MES-05: compra de antes do 1º dia (fechamento 25) fica fora do gasto por dia', async () => {
    const l = await montarLedger();
    l.relogio.definir('2026-12-03T15:00:00Z');
    const cartao = await l.pedir('POST', '/meios-pagamento', {
      nome: 'Nubank',
      tipo: 'CREDITO',
      diaFechamento: 25,
      diaVencimento: 5,
      emissor: 'GENERICO',
    });
    expect(cartao.status).toBe(201);
    const nubank = (await corpo<Item>(cartao)).id;
    const comprar = async (data: string, valor: number) => {
      seq += 1;
      const res = await l.pedir('POST', '/lancamentos', {
        estabelecimento: `Fechamento ${seq}`,
        data,
        valor,
        meioPagamentoId: nubank,
        responsavelId: l.titular,
      });
      expect(res.status).toBe(201);
      expect((await corpo<{ competencia: string }>(res)).competencia).toBe('2026-12');
    };
    await comprar('2026-11-26', 10000);
    await comprar('2026-12-02', 5000);

    const r = await resumo(l);
    expect(r.periodo).toBe('ATUAL');
    expect(r.variaveis).toBe(15000);
    expect(r.despesas).toBe(15000);
    expect(r.gastoPorDia).toBe(1667);
    expect(r.projecao).toBe(51667);
  });

  test('RN-MES-08: gastoDiario soma variáveis − estornos por dia e ignora fixos, reserva, terceiros, outro mês civil e datas futuras', async () => {
    const base = await montarLedger();
    base.relogio.definir('2026-12-17T15:00:00Z');
    const l = { ...base, ...(await base.novoUsuario('Bia Diaria')) };
    const mae = await criarMae(l);
    expect(
      (
        await l.pedir('POST', '/recorrencias', {
          descricao: 'Aluguel',
          valorPadrao: 3000,
          diaMes: 5,
          meioPagamentoId: l.contaPropria,
          responsavelId: l.titular,
          inicioCompetencia: '2026-12',
        })
      ).status,
    ).toBe(201);
    expect((await l.pedir('POST', '/recorrencias/geracao', { competencia: '2026-12' })).status).toBe(200);
    await lancar(l, { valor: 4500, data: '2026-12-03' });
    await lancar(l, { tipo: 'ESTORNO', valor: 500, data: '2026-12-03' });
    await lancar(l, { valor: 12000, data: '2026-12-10' });
    await lancar(l, { valor: 800, data: '2026-12-06', pagoComReserva: true });
    await lancar(l, { valor: 900, data: '2026-12-07', responsavelId: mae });
    await lancar(l, { valor: 1100, data: '2026-11-28' });
    await lancar(l, { valor: 1300, data: '2026-12-20' });

    const r = await resumo(l);
    expect(r.gastoDiario).toEqual([
      { dia: 3, total: 4000 },
      { dia: 10, total: 12000 },
    ]);
    expect((await resumo(l, '?competencia=2027-01')).gastoDiario).toEqual([]);
  });

  test('competência inválida responde 400', async () => {
    const l = await montarLedger({ comCredito: false });
    expect((await l.pedir('GET', '/mes/resumo?competencia=2026-13')).status).toBe(400);
  });
});

describe('tetos do mês no resumo (RN-TET-01, RN-TET-04 a 06)', () => {
  const definirTeto = async (l: Ledger, categoriaId: number, valor: number | null) =>
    expect((await l.pedir('PUT', `/tetos/${categoriaId}`, { valor })).status).toBe(200);

  test('TETO CA-01: desligado, `tetos` é null mesmo com tetos gravados; ligado sem teto é []; religar traz de volta', async () => {
    const l = await montarLedger({ comCredito: false });
    await definirTeto(l, l.mercado, 10000);
    expect((await resumo(l)).tetos).toBeNull();
    await preferencias(l, { tetoPorCategoria: true });
    expect((await resumo(l)).tetos).toEqual([
      { categoriaId: l.mercado, nome: 'Mercado', teto: 10000, consumo: 0, uso: 0, situacao: 'NEUTRO' },
    ]);
    // O teto vale a partir do mês em que foi definido: o anterior continua sem nenhum.
    expect((await resumo(l, '?competencia=2026-11')).tetos).toEqual([]);
    await preferencias(l, { tetoPorCategoria: false });
    expect((await resumo(l)).tetos).toBeNull();
    await preferencias(l, { tetoPorCategoria: true });
    expect((await resumo(l)).tetos).toHaveLength(1);
    await definirTeto(l, l.mercado, null);
    expect((await resumo(l)).tetos).toEqual([]);
  });

  test('TETO CA-04: conta só a minha parte da divisão, sem reserva e com estorno abatido; "incluir terceiros" soma a parte deles', async () => {
    const l = await montarLedger({ comCredito: false });
    const mae = await criarMae(l);
    await preferencias(l, { tetoPorCategoria: true });
    await definirTeto(l, l.mercado, 6000);
    await lancar(l, {
      valor: 10000,
      categoriaId: l.mercado,
      divisao: [
        { responsavelId: l.titular, valor: 6000 },
        { responsavelId: mae, valor: 4000 },
      ],
    });
    await lancar(l, { valor: 5000, categoriaId: l.mercado, pagoComReserva: true });
    await lancar(l, { tipo: 'ESTORNO', valor: 1000, categoriaId: l.mercado });
    await lancar(l, { valor: 7000, categoriaId: l.restaurantes });

    expect((await resumo(l)).tetos).toEqual([
      { categoriaId: l.mercado, nome: 'Mercado', teto: 6000, consumo: 5000, uso: 83, situacao: 'ATENCAO' },
    ]);
    await preferencias(l, { incluirTerceirosNoSaldo: true });
    expect((await resumo(l)).tetos?.[0]).toMatchObject({ consumo: 9000, uso: 150, situacao: 'EXCEDIDO' });
  });

  test('RN-TET-06: categoria inativada mantém o teto e só aparece no mês em que houve consumo', async () => {
    const l = await montarLedger({ comCredito: false });
    await preferencias(l, { tetoPorCategoria: true });
    await definirTeto(l, l.mercado, 10000);
    await lancar(l, { valor: 2500, categoriaId: l.mercado });
    expect((await l.pedir('POST', `/categorias/${l.mercado}/inativar`)).status).toBe(200);
    expect((await resumo(l)).tetos?.map((t) => [t.nome, t.consumo])).toEqual([['Mercado', 2500]]);
    expect((await resumo(l, '?competencia=2027-01')).tetos).toEqual([]);
  });

  test('RN-ISO-01: os tetos e o consumo de uma pessoa não aparecem no resumo de outra', async () => {
    const l = await montarLedger({ comCredito: false });
    const outra = { ...l, ...(await l.novoUsuario('Outra Pessoa')) };
    await definirTeto(l, l.mercado, 10000);
    await lancar(l, { valor: 2500, categoriaId: l.mercado });
    await preferencias(outra, { tetoPorCategoria: true });
    expect((await resumo(outra)).tetos).toEqual([]);
  });

  test('propriedade: a soma do consumo das categorias de um grupo é o consumo do grupo no 50/30/20', async () => {
    const l = await montarLedger({ comCredito: false });
    const mae = await criarMae(l);
    const nova = async (nome: string, grupoOrcamento: string) =>
      (await corpo<Item>(await l.pedir('POST', '/categorias', { nome, grupoOrcamento }))).id;
    const grupoDe = new Map([
      [await nova('N1', 'NECESSIDADES'), 'NECESSIDADES'],
      [await nova('N2', 'NECESSIDADES'), 'NECESSIDADES'],
      [await nova('D1', 'DESEJOS'), 'DESEJOS'],
      [await nova('P1', 'POUPANCA_DIVIDAS'), 'POUPANCA_DIVIDAS'],
    ] as const);
    const lancamento = fc.record({
      valor: fc.integer({ min: 2, max: 500_000 }),
      categoriaId: fc.constantFrom(...grupoDe.keys()),
      forma: fc.constantFrom('minha', 'da mãe', 'dividida', 'reserva', 'estorno'),
    });
    const extras = (forma: string, valor: number) => {
      if (forma === 'da mãe') return { responsavelId: mae };
      if (forma === 'reserva') return { pagoComReserva: true };
      if (forma === 'estorno') return { tipo: 'ESTORNO' };
      if (forma === 'dividida') {
        const divisao = [
          { responsavelId: l.titular, valor: valor - 1 },
          { responsavelId: mae, valor: 1 },
        ];
        return { divisao };
      }
      return {};
    };
    let mes = 0;
    await fc.assert(
      fc.asyncProperty(fc.array(lancamento, { minLength: 1, maxLength: 5 }), async (itens) => {
        mes += 1;
        const texto = `${2010 + Math.floor(mes / 12)}-${String((mes % 12) + 1).padStart(2, '0')}`;
        for (const { valor, categoriaId, forma } of itens) {
          await lancar(l, {
            valor,
            categoriaId,
            data: `${texto}-05`,
            competencia: texto,
            ...extras(forma, valor),
          });
        }
        const c = Competencia.parse(texto);
        if (!c.ok) throw c.erro;
        const lido = await new UnitOfWorkPostgres(l.pool).executar(async (cx) => {
          const consulta = new ConsultaResumoPostgres(cx, l.u.id);
          const saida = [];
          for (const incluirTerceiros of [false, true]) {
            const agregados = await consulta.agregar(c.valor, { hoje: '2026-12-07', incluirTerceiros });
            const porCategoria = await consulta.consumoPorCategoria(c.valor, incluirTerceiros);
            saida.push({ grupos: agregados.consumoPorGrupo, porCategoria });
          }
          return ok(saida);
        });
        if (!lido.ok) throw lido.erro;
        for (const { grupos, porCategoria } of lido.valor) {
          const somas = { NECESSIDADES: 0, DESEJOS: 0, POUPANCA_DIVIDAS: 0 };
          for (const [id, g] of grupoDe) somas[g] += porCategoria.get(id) ?? 0;
          expect(somas).toEqual(grupos);
        }
      }),
      // 5 × 16 = 80 lançamentos no pior caso: abaixo do limite de 100 pedidos por minuto por usuário.
      { numRuns: 16 },
    );
  });
});
