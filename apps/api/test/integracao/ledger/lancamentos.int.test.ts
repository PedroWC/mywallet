import { describe, expect, test } from 'bun:test';
import type { LancamentoDto, PaginaLancamentosDto } from '@extrato/shared';
import { inserirLancamentoDireto } from '../../support/lancamentos';
import { montarLedger } from '../../support/ledger-http';
import { consultar, executar } from '../../support/postgres';

const corpo = async <T>(res: Response) => (await res.json()) as T;

describe('Lançamentos: criação, edição, exclusão e listagem (Fase 2)', () => {
  test('HU-09 #2 / RF-LAN-01: sem data usa hoje, competência automática e valor em centavos', async () => {
    const { pool, pedir, contaPropria, titular } = await montarLedger();
    const res = await pedir('POST', '/lancamentos', {
      valor: 4590,
      estabelecimento: 'Comper',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
    });
    expect(res.status).toBe(201);
    const l = await corpo<LancamentoDto>(res);
    expect(l).toMatchObject({
      data: '2026-12-07',
      competencia: '2026-12',
      competenciaManual: false,
      valor: 4590,
      tipo: 'DESPESA',
      conferido: false,
      emFaturaFechada: false,
      meioPagamento: { id: contaPropria },
      responsavel: { id: titular, titular: true },
      categoria: null,
    });
    const [linha] = await consultar<{ VALOR: number }>(pool, 'SELECT valor FROM lancamento WHERE id = :id', {
      id: l.id,
    });
    expect(linha?.VALOR).toBe(45.9);
  });

  test('HU-09 #3/#4: crédito depois do fechamento vai ao mês seguinte; competência informada é manual', async () => {
    const { pedir, credito, titular } = await montarLedger();
    const base = { valor: 1000, estabelecimento: 'Loja', meioPagamentoId: credito, responsavelId: titular };
    const r3 = await corpo<LancamentoDto>(
      await pedir('POST', '/lancamentos', { ...base, data: '2026-12-12' }),
    );
    expect(r3.competencia).toBe('2027-01');
    expect(r3.competenciaManual).toBe(false);
    const r4 = await corpo<LancamentoDto>(
      await pedir('POST', '/lancamentos', { ...base, estabelecimento: 'Outra', competencia: '2027-02' }),
    );
    expect(r4.competencia).toBe('2027-02');
    expect(r4.competenciaManual).toBe(true);
  });

  test('RN-LAN-03: com a convenção INICIO_CICLO o ciclo 11/12 a 10/01 é a competência de dezembro', async () => {
    const { pedir, credito, titular } = await montarLedger();
    const prefs = await corpo<Record<string, unknown>>(await pedir('GET', '/preferencias'));
    const salvar = await pedir('PUT', '/preferencias', { ...prefs, convencaoCompetencia: 'INICIO_CICLO' });
    expect(salvar.status).toBe(200);
    const base = { valor: 1000, estabelecimento: 'Loja', meioPagamentoId: credito, responsavelId: titular };
    const criar = async (data: string) =>
      corpo<LancamentoDto>(await pedir('POST', '/lancamentos', { ...base, estabelecimento: data, data }));
    // Fecha dia 10: a fatura que fecha em 10/01 abrange 11/12 a 10/01 e é "de dezembro".
    expect((await criar('2026-12-10')).competencia).toBe('2026-11');
    expect((await criar('2026-12-11')).competencia).toBe('2026-12');
    const virada = await criar('2026-12-07'); // ainda no ciclo de novembro
    expect(virada.competencia).toBe('2026-11');
    expect(virada.competenciaManual).toBe(false);
    // RN-LAN-05: mudar a data recalcula pela mesma convenção.
    const editado = await corpo<LancamentoDto>(
      await pedir('PUT', `/lancamentos/${virada.id}`, {
        ...base,
        estabelecimento: 'Loja',
        data: '2026-12-20',
      }),
    );
    expect(editado.competencia).toBe('2026-12');
    // Voltar à convenção anterior vale para os próximos lançamentos; os gravados não mudam.
    await pedir('PUT', '/preferencias', { ...prefs, convencaoCompetencia: 'FIM_CICLO' });
    expect((await criar('2026-12-20')).competencia).toBe('2027-01');
    const lista = await corpo<PaginaLancamentosDto>(await pedir('GET', '/lancamentos?competencia=2026-12'));
    expect(lista.itens.some((i) => i.id === editado.id)).toBe(true);
  });

  test('HU-09 #5 / RN-LAN-01: receita, estorno e aporte gravados positivos; totais por efeito', async () => {
    const { pedir, contaPropria, titular } = await montarLedger();
    for (const tipo of ['RECEITA', 'ESTORNO', 'APORTE_RESERVA']) {
      const res = await pedir('POST', '/lancamentos', {
        tipo,
        valor: 1000,
        estabelecimento: `Item ${tipo}`,
        meioPagamentoId: tipo === 'APORTE_RESERVA' ? null : contaPropria,
        responsavelId: titular,
      });
      expect(res.status).toBe(201);
      expect((await corpo<LancamentoDto>(res)).valor).toBe(1000);
    }
    const p = await corpo<PaginaLancamentosDto>(await pedir('GET', '/lancamentos?competencia=2026-12'));
    expect(p.total).toBe(3);
    expect(p.totais).toEqual({ saidas: 1000, entradas: 2000, liquido: -1000 });
  });

  test('HU-09 #7, RN-LAN-10, RF-LAN-12: valor zero, data muito futura e observação', async () => {
    const { pedir, contaPropria, titular, contar, u } = await montarLedger();
    const base = { estabelecimento: 'Comper', meioPagamentoId: contaPropria, responsavelId: titular };
    const zero = await pedir('POST', '/lancamentos', { ...base, valor: 0 });
    expect(zero.status).toBe(400);
    expect((await corpo<{ erros: { campo: string }[] }>(zero)).erros[0]?.campo).toBe('valor');
    expect(await contar('SELECT COUNT(*) AS n FROM lancamento WHERE usuario_id = :u', { u: u.id })).toBe(0);

    const futura = await pedir('POST', '/lancamentos', { ...base, valor: 100, data: '2027-12-09' });
    expect(futura.status).toBe(400);
    expect((await corpo<{ code: string }>(futura)).code).toBe('DATA_MUITO_FUTURA');

    const obs = await pedir('POST', '/lancamentos', { ...base, valor: 100, observacao: 'presente da Ana' });
    expect((await corpo<LancamentoDto>(obs)).observacao).toBe('presente da Ana');
  });

  test('RN-CAD-05: meio inativo recusa criação, mas edição que não troca o meio passa', async () => {
    const { pedir, credito, titular } = await montarLedger();
    const criado = await corpo<LancamentoDto>(
      await pedir('POST', '/lancamentos', {
        valor: 500,
        estabelecimento: 'Padaria',
        data: '2026-12-05',
        meioPagamentoId: credito,
        responsavelId: titular,
      }),
    );
    expect((await pedir('POST', `/meios-pagamento/${credito}/inativar`)).status).toBe(200);
    const novo = await pedir('POST', '/lancamentos', {
      valor: 600,
      estabelecimento: 'Padaria 2',
      meioPagamentoId: credito,
      responsavelId: titular,
    });
    expect(novo.status).toBe(422);
    expect((await corpo<{ code: string }>(novo)).code).toBe('CADASTRO_INATIVO');

    const put = await pedir('PUT', `/lancamentos/${criado.id}`, {
      valor: 500,
      estabelecimento: 'Padaria',
      data: '2026-12-05',
      meioPagamentoId: credito,
      responsavelId: titular,
      observacao: 'troquei só isto',
    });
    expect(put.status).toBe(200);
    expect((await corpo<LancamentoDto>(put)).observacao).toBe('troquei só isto');
  });

  test('HU-11 #1 e Review Focus 1: edição reflete no total; trocar crédito por Pix recalcula a competência', async () => {
    const { pedir, credito, titular, mercado } = await montarLedger();
    const pix = await corpo<{ id: number }>(
      await pedir('POST', '/meios-pagamento', { nome: 'Pix', tipo: 'PIX' }),
    );
    const a = await corpo<LancamentoDto>(
      await pedir('POST', '/lancamentos', {
        valor: 1000,
        estabelecimento: 'Comper',
        data: '2026-12-05',
        meioPagamentoId: credito,
        responsavelId: titular,
      }),
    );
    const put = await pedir('PUT', `/lancamentos/${a.id}`, {
      valor: 2500,
      estabelecimento: 'Comper',
      data: '2026-12-05',
      meioPagamentoId: credito,
      responsavelId: titular,
      categoriaId: mercado,
    });
    expect(put.status).toBe(200);
    expect((await corpo<LancamentoDto>(put)).categoria?.id).toBe(mercado);
    const p = await corpo<PaginaLancamentosDto>(await pedir('GET', '/lancamentos?competencia=2026-12'));
    expect(p.totais.saidas).toBe(2500);

    const b = await corpo<LancamentoDto>(
      await pedir('POST', '/lancamentos', {
        valor: 700,
        estabelecimento: 'Livraria',
        data: '2026-12-12',
        meioPagamentoId: credito,
        responsavelId: titular,
      }),
    );
    expect(b.competencia).toBe('2027-01');
    const trocado = await pedir('PUT', `/lancamentos/${b.id}`, {
      valor: 700,
      estabelecimento: 'Livraria',
      data: '2026-12-12',
      meioPagamentoId: pix.id,
      responsavelId: titular,
    });
    expect(trocado.status).toBe(200);
    expect((await corpo<LancamentoDto>(trocado)).competencia).toBe('2026-12');
  });

  test('HU-11 #2 / RN-LAN-08: conferido exige confirmação para editar valor e para excluir', async () => {
    const { pool, u, pedir, contaPropria, titular } = await montarLedger();
    const id = await inserirLancamentoDireto(pool, u.id, {
      meioId: contaPropria,
      responsavelId: titular,
      data: '2026-12-03',
      valor: 1500,
      conferido: true,
    });
    const corpoPut = {
      valor: 1600,
      estabelecimento: 'Comper',
      data: '2026-12-03',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
    };
    const sem = await pedir('PUT', `/lancamentos/${id}`, corpoPut);
    expect(sem.status).toBe(409);
    expect((await corpo<{ code: string }>(sem)).code).toBe('CONFIRMACAO_CONFERIDO_NECESSARIA');
    const com = await pedir('PUT', `/lancamentos/${id}`, { ...corpoPut, confirmarConferido: true });
    expect(com.status).toBe(200);
    expect((await corpo<LancamentoDto>(com)).conferido).toBe(false);

    const outro = await inserirLancamentoDireto(pool, u.id, {
      meioId: contaPropria,
      responsavelId: titular,
      estabelecimento: 'Outro',
      conferido: true,
    });
    const del = await pedir('DELETE', `/lancamentos/${outro}`);
    expect(del.status).toBe(409);
    expect((await corpo<{ code: string }>(del)).code).toBe('CONFIRMACAO_CONFERIDO_NECESSARIA');
    expect((await pedir('DELETE', `/lancamentos/${outro}?confirmarConferido=true`)).status).toBe(204);
  });

  test('HU-11 #4: excluir e depois consultar responde 404', async () => {
    const { pedir, contaPropria, titular } = await montarLedger();
    const l = await corpo<LancamentoDto>(
      await pedir('POST', '/lancamentos', {
        valor: 300,
        estabelecimento: 'Banca',
        meioPagamentoId: contaPropria,
        responsavelId: titular,
      }),
    );
    expect((await pedir('GET', `/lancamentos/${l.id}`)).status).toBe(200);
    expect((await pedir('DELETE', `/lancamentos/${l.id}`)).status).toBe(204);
    expect((await pedir('GET', `/lancamentos/${l.id}`)).status).toBe(404);
  });

  test('HU-12 #1/#2 / RF-LAN-09: cada filtro devolve só os correspondentes e totais deles', async () => {
    const { pool, u, pedir, contaPropria, credito, titular, mercado, restaurantes } = await montarLedger();
    const mae = await corpo<{ id: number }>(await pedir('POST', '/responsaveis', { nome: 'Mãe' }));
    const ins = (p: Parameters<typeof inserirLancamentoDireto>[2]) => inserirLancamentoDireto(pool, u.id, p);
    const comum = { meioId: contaPropria, responsavelId: titular, data: '2026-12-02' };
    const idCredito = await ins({ ...comum, meioId: credito, estabelecimento: 'Posto', valor: 100 });
    const idMae = await ins({ ...comum, responsavelId: mae.id, estabelecimento: 'Farmácia', valor: 200 });
    const idMercado = await ins({ ...comum, categoriaId: mercado, estabelecimento: 'Comper', valor: 300 });
    const idPizza = await ins({
      ...comum,
      categoriaId: restaurantes,
      estabelecimento: 'Pizza Hut',
      valor: 400,
    });
    const idReceita = await ins({
      ...comum,
      tipo: 'RECEITA',
      categoriaId: mercado,
      estabelecimento: 'Salário',
      valor: 500,
    });
    const idConferido = await ins({
      ...comum,
      categoriaId: mercado,
      estabelecimento: 'Conferido',
      valor: 600,
      conferido: true,
    });

    const ids = async (q: string) => {
      const p = await corpo<PaginaLancamentosDto>(
        await pedir('GET', `/lancamentos?competencia=2026-12&${q}`),
      );
      return { ids: p.itens.map((i) => i.id).sort((x, y) => x - y), totais: p.totais };
    };
    expect(await ids(`meioId=${credito}`)).toEqual({
      ids: [idCredito],
      totais: { saidas: 100, entradas: 0, liquido: 100 },
    });
    expect((await ids(`responsavelId=${mae.id}`)).ids).toEqual([idMae]);
    expect((await ids(`categoriaId=${restaurantes}`)).ids).toEqual([idPizza]);
    expect(await ids('tipo=RECEITA')).toEqual({
      ids: [idReceita],
      totais: { saidas: 0, entradas: 500, liquido: -500 },
    });
    expect((await ids('texto=pizza')).ids).toEqual([idPizza]);
    expect((await ids('conferido=false')).ids).toEqual(
      [idCredito, idMae, idMercado, idPizza, idReceita].sort((x, y) => x - y),
    );
    expect(await ids('semCategoria=true')).toEqual({
      ids: [idCredito, idMae].sort((x, y) => x - y),
      totais: { saidas: 300, entradas: 0, liquido: 300 },
    });
    // Mês F2: o dia do calendário filtra por data exata (e a data inválida é recusada).
    expect((await ids('data=2026-12-02')).ids.length).toBe(6);
    expect((await ids('data=2026-12-30')).ids).toEqual([]);
    expect((await pedir('GET', '/lancamentos?data=07/12/2026')).status).toBe(400);
    expect(idConferido).toBeGreaterThan(0);
    expect((await pedir('GET', `/lancamentos?categoriaId=${mercado}&semCategoria=true`)).status).toBe(400);
  });

  test('HU-12 #3: 120 lançamentos paginados de 50', async () => {
    const { pool, u, contaPropria, titular, pedir } = await montarLedger();
    await executar(
      pool,
      `INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, estabelecimento,
         estabelecimento_normalizado, valor, meio_pagamento_id, responsavel_id)
       SELECT :u::integer, 'DESPESA', DATE '2026-12-01', DATE '2026-12-01', 'Loja ' || g, 'loja ' || g,
         1, :m::integer, :r::integer FROM generate_series(1, 120) AS g`,
      { u: u.id, m: contaPropria, r: titular },
    );
    const p1 = await corpo<PaginaLancamentosDto>(
      await pedir('GET', '/lancamentos?competencia=2026-12&tamanho=50'),
    );
    expect(p1.total).toBe(120);
    expect(p1.itens).toHaveLength(50);
    expect(p1.totais.saidas).toBe(12000);
    const p3 = await corpo<PaginaLancamentosDto>(
      await pedir('GET', '/lancamentos?competencia=2026-12&tamanho=50&pagina=3'),
    );
    expect(p3.itens).toHaveLength(20);
    expect(p3).toMatchObject({ pagina: 3, tamanho: 50, total: 120 });
  });

  test('RNF-05 / RN-ISO-02: outro usuário recebe 404 em leitura, edição e exclusão, e não usa cadastros alheios', async () => {
    const { pedir, contaPropria, titular, novoUsuario } = await montarLedger();
    const l = await corpo<LancamentoDto>(
      await pedir('POST', '/lancamentos', {
        valor: 300,
        estabelecimento: 'Banca',
        meioPagamentoId: contaPropria,
        responsavelId: titular,
      }),
    );
    const b = await novoUsuario('Bruno Ledger');
    const corpoB = {
      valor: 1,
      estabelecimento: 'X',
      data: '2026-12-01',
      meioPagamentoId: b.contaPropria,
      responsavelId: b.titular,
    };
    expect((await b.pedir('GET', `/lancamentos/${l.id}`)).status).toBe(404);
    expect((await b.pedir('PUT', `/lancamentos/${l.id}`, corpoB)).status).toBe(404);
    expect((await b.pedir('DELETE', `/lancamentos/${l.id}?confirmarConferido=true`)).status).toBe(404);
    expect((await b.pedir('GET', '/lancamentos/abc')).status).toBe(404);
    const lista = await corpo<PaginaLancamentosDto>(await b.pedir('GET', '/lancamentos'));
    expect(lista.total).toBe(0);
    const alheio = await b.pedir('POST', '/lancamentos', { ...corpoB, meioPagamentoId: contaPropria });
    expect(alheio.status).toBe(404);
    expect((await pedir('GET', `/lancamentos/${l.id}`)).status).toBe(200);
  });
});

describe('Lançamentos: referências alheias e inativas (RN-ISO-02, RN-CAD-05)', () => {
  test('RN-ISO-02: POST com responsável ou categoria de outro usuário responde 404', async () => {
    const { pedir, contaPropria, titular, novoUsuario } = await montarLedger();
    const b = await novoUsuario('Bruno Referências');
    const base = { valor: 100, estabelecimento: 'X', meioPagamentoId: contaPropria, responsavelId: titular };
    const resp = await pedir('POST', '/lancamentos', { ...base, responsavelId: b.titular });
    expect(resp.status).toBe(404);
    const cat = await pedir('POST', '/lancamentos', { ...base, categoriaId: b.mercado });
    expect(cat.status).toBe(404);
  });

  test('RN-CAD-05: PUT trocando para meio, responsável ou categoria inativos responde 422', async () => {
    const { pedir, contaPropria, credito, titular, restaurantes } = await montarLedger();
    const mae = await corpo<{ id: number }>(await pedir('POST', '/responsaveis', { nome: 'Mãe' }));
    const base = {
      valor: 100,
      estabelecimento: 'Troca',
      data: '2026-12-04',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
    };
    const l = await corpo<LancamentoDto>(await pedir('POST', '/lancamentos', base));
    await pedir('POST', `/meios-pagamento/${credito}/inativar`);
    await pedir('POST', `/responsaveis/${mae.id}/inativar`);
    await pedir('POST', `/categorias/${restaurantes}/inativar`);
    for (const troca of [
      { meioPagamentoId: credito },
      { responsavelId: mae.id },
      { categoriaId: restaurantes },
    ]) {
      const r = await pedir('PUT', `/lancamentos/${l.id}`, { ...base, ...troca });
      expect(r.status).toBe(422);
      expect((await corpo<{ code: string }>(r)).code).toBe('CADASTRO_INATIVO');
    }
  });
});
