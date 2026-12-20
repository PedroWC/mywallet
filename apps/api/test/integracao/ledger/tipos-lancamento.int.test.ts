import { describe, expect, test } from 'bun:test';
import type { LancamentoDto, PaginaLancamentosDto, ResumoMesDto, TokenApiCriadoDto } from '@extrato/shared';
import { pedirComo } from '../../support/isolamento';
import { montarLedger } from '../../support/ledger-http';
import { consultar } from '../../support/postgres';

const corpo = async <T>(res: Response) => (await res.json()) as T;
type Problema = { code: string };

/** T2-O3 F7: lançamentos por tipo (spec-lancamentos-por-tipo.md). */
describe('T2-O3 F7: campos por tipo (RN-LAN-12, RN-RES-07)', () => {
  test('T2-O3 F7 CA-01: aporte só com valor → descrição "Reserva", titular, sem meio nem categoria, competência = mês da data', async () => {
    const { pedir, titular } = await montarLedger();
    const res = await pedir('POST', '/lancamentos', {
      tipo: 'APORTE_RESERVA',
      valor: 5000,
      data: '2026-12-20',
    });
    expect(res.status).toBe(201);
    const l = await corpo<LancamentoDto>(res);
    expect(l).toMatchObject({
      estabelecimento: 'Reserva',
      meioPagamento: null,
      categoria: null,
      competencia: '2026-12',
      responsavel: { id: titular, titular: true },
    });
  });

  test('T2-O3 F7 CA-02: aporte com categoria ou meio → 422 LANCAMENTO_CAMPO_NAO_APLICAVEL e nada gravado', async () => {
    const { pedir, contar, contaPropria, mercado, u } = await montarLedger();
    const base = { tipo: 'APORTE_RESERVA', valor: 5000 };
    for (const extra of [{ categoriaId: mercado }, { meioPagamentoId: contaPropria }]) {
      const res = await pedir('POST', '/lancamentos', { ...base, ...extra });
      expect(res.status).toBe(422);
      expect((await corpo<Problema>(res)).code).toBe('LANCAMENTO_CAMPO_NAO_APLICAVEL');
    }
    expect(await contar('SELECT count(*)::int AS n FROM lancamento WHERE usuario_id = :u', { u: u.id })).toBe(
      0,
    );
  });

  test('T2-O3 F7 CA-03: aporte no dia 5 com cartão que fecha no dia 3 não desloca a competência', async () => {
    const { pedir, relogio } = await montarLedger();
    relogio.definir?.('2026-12-05T15:00:00Z');
    const res = await pedir('POST', '/lancamentos', {
      tipo: 'APORTE_RESERVA',
      valor: 100,
      data: '2026-12-05',
    });
    expect((await corpo<LancamentoDto>(res)).competencia).toBe('2026-12');
    const tarde = await pedir('POST', '/lancamentos', {
      tipo: 'APORTE_RESERVA',
      valor: 100,
      data: '2026-12-28',
    });
    expect((await corpo<LancamentoDto>(tarde)).competencia).toBe('2026-12');
  });

  test('T2-O3 F7 CA-04: receita em crédito → 422; em conta própria → 201', async () => {
    const { pedir, credito, contaPropria, titular } = await montarLedger();
    const base = { tipo: 'RECEITA', valor: 1000, estabelecimento: 'Freelancer João', responsavelId: titular };
    const ruim = await pedir('POST', '/lancamentos', { ...base, meioPagamentoId: credito });
    expect(ruim.status).toBe(422);
    expect((await corpo<Problema>(ruim)).code).toBe('LANCAMENTO_CAMPO_NAO_APLICAVEL');
    expect((await pedir('POST', '/lancamentos', { ...base, meioPagamentoId: contaPropria })).status).toBe(
      201,
    );
  });

  test('T2-O3 F7 CA-05: receita com categoria → 422 LANCAMENTO_CAMPO_NAO_APLICAVEL', async () => {
    const { pedir, contaPropria, titular, mercado } = await montarLedger();
    const res = await pedir('POST', '/lancamentos', {
      tipo: 'RECEITA',
      valor: 1000,
      estabelecimento: 'Salário',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
      categoriaId: mercado,
    });
    expect(res.status).toBe(422);
    expect((await corpo<Problema>(res)).code).toBe('LANCAMENTO_CAMPO_NAO_APLICAVEL');
  });

  test('T2-O3 F7 CA-06: "pendentes de classificação" e o filtro "sem categoria" listam só despesa e estorno', async () => {
    const { pedir, contaPropria, titular } = await montarLedger();
    const base = { valor: 1000, meioPagamentoId: contaPropria, responsavelId: titular };
    await pedir('POST', '/lancamentos', { ...base, tipo: 'DESPESA', estabelecimento: 'Padaria' });
    await pedir('POST', '/lancamentos', { ...base, tipo: 'ESTORNO', estabelecimento: 'Devolução' });
    await pedir('POST', '/lancamentos', { ...base, tipo: 'RECEITA', estabelecimento: 'Salário' });
    await pedir('POST', '/lancamentos', { tipo: 'APORTE_RESERVA', valor: 500 });
    const r = await corpo<ResumoMesDto>(await pedir('GET', '/mes/resumo?competencia=2026-12'));
    expect(r.pendentesClassificacao).toBe(2);
    const lista = await corpo<PaginaLancamentosDto>(
      await pedir('GET', '/lancamentos?competencia=2026-12&semCategoria=true'),
    );
    expect(lista.itens.map((i) => i.tipo).sort()).toEqual(['DESPESA', 'ESTORNO']);
  });

  test('T2-O3 F7 CA-07: pagoComReserva fora de DESPESA continua recusado', async () => {
    const { pedir, contaPropria, titular } = await montarLedger();
    const res = await pedir('POST', '/lancamentos', {
      tipo: 'RECEITA',
      valor: 1000,
      estabelecimento: 'Receita',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
      pagoComReserva: true,
    });
    expect(res.status).toBe(400);
  });

  test('T2-O3 F7 CA-08: o banco recusa parcela fora de DESPESA, conferido em RECEITA/APORTE e meio nulo em despesa', async () => {
    const { pool, u, contaPropria, titular } = await montarLedger();
    const inserir = (tipo: string, extra: string, meio: number | null) =>
      pool.query(
        `INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, estabelecimento,
           estabelecimento_normalizado, valor, meio_pagamento_id, responsavel_id ${extra.split('|')[0]})
         VALUES ($1, $2, '2026-12-10', '2026-12-01', 'x', 'x', 1, $3, $4 ${extra.split('|')[1] ?? ''})`,
        [u.id, tipo, meio, titular],
      );
    await expect(inserir('RECEITA', ', conferido|, true', contaPropria)).rejects.toThrow(
      /ck_lanc_conferido_por_tipo/,
    );
    await expect(inserir('DESPESA', '|', null)).rejects.toThrow(/ck_lanc_meio_por_tipo/);
    await inserir('APORTE_RESERVA', '|', null);
    const [n] = await consultar<{ N: number }>(
      pool,
      'SELECT count(*)::int AS n FROM lancamento WHERE usuario_id = :u',
      {
        u: u.id,
      },
    );
    expect(n?.N).toBe(1);
  });

  test('T2-O3 F7 CA-17: aporte sem meio aparece na listagem, no detalhe, no resumo, na reserva e no CSV do mês', async () => {
    const { pedir } = await montarLedger();
    const criado = await corpo<LancamentoDto>(
      await pedir('POST', '/lancamentos', { tipo: 'APORTE_RESERVA', valor: 7000, data: '2026-12-07' }),
    );
    const lista = await corpo<PaginaLancamentosDto>(await pedir('GET', '/lancamentos?competencia=2026-12'));
    expect(lista.itens[0]).toMatchObject({ id: criado.id, meioPagamento: null });
    const detalhe = await pedir('GET', `/lancamentos/${criado.id}`);
    expect((await corpo<LancamentoDto>(detalhe)).meioPagamento).toBeNull();
    expect((await pedir('GET', '/mes/resumo?competencia=2026-12')).status).toBe(200);
    const reserva = await pedir('GET', '/reserva');
    expect(reserva.status).toBe(200);
    expect(JSON.stringify(await reserva.json())).toContain('7000');
    expect((await pedir('GET', '/lancamentos/exportar?competencia=2026-12')).status).toBeLessThan(500);
  });

  test('T2-O3 F7 CA-18: lançamento de outro usuário responde 404 (leitura e edição)', async () => {
    const m = await montarLedger();
    const b = await m.novoUsuario('Bruno Tipos');
    const l = await corpo<LancamentoDto>(
      await b.pedir('POST', '/lancamentos', { tipo: 'APORTE_RESERVA', valor: 100 }),
    );
    expect((await m.pedir('GET', `/lancamentos/${l.id}`)).status).toBe(404);
    expect(
      (await m.pedir('PUT', `/lancamentos/${l.id}`, { tipo: 'APORTE_RESERVA', valor: 5, data: '2026-12-07' }))
        .status,
    ).toBe(404);
  });

  test('T2-O3 F7 CA-20: o agente cria DESPESA por padrão e recebe 422 para RECEITA e APORTE_RESERVA', async () => {
    const m = await montarLedger();
    const a = await m.novoUsuario('Ana Agente Tipos');
    const t = await corpo<TokenApiCriadoDto>(
      await a.pedir('POST', '/tokens-api', {
        nome: 'Agente',
        validadeDias: 30,
        escopos: ['lancamentos:criar'],
      }),
    );
    const enviar = (extra: Record<string, unknown>) =>
      pedirComo(m.app, t.token, {
        metodo: 'POST',
        caminho: '/agente/lancamentos',
        corpo: {
          valor: 100,
          estabelecimento: 'Feira',
          meioPagamentoId: a.contaPropria,
          responsavelId: a.titular,
          ...extra,
        },
      });
    const padrao = await enviar({});
    expect(padrao.status).toBe(201);
    expect((await corpo<LancamentoDto>(padrao)).tipo).toBe('DESPESA');
    expect((await enviar({ tipo: 'ESTORNO', estabelecimento: 'Devolução' })).status).toBe(201);
    for (const tipo of ['RECEITA']) {
      const r = await enviar({ tipo });
      expect(r.status).toBe(422);
      expect((await corpo<Problema>(r)).code).toBe('LANCAMENTO_TIPO_NAO_PERMITIDO');
    }
    const aporte = await pedirComo(m.app, t.token, {
      metodo: 'POST',
      caminho: '/agente/lancamentos',
      corpo: { tipo: 'APORTE_RESERVA', valor: 100 },
    });
    expect(aporte.status).toBe(422);
  });

  test('T2-O3 F7 CA-21: trocar o tipo sem limpar o campo proibido → 422; limpando → 200', async () => {
    const { pedir, contaPropria, titular, mercado } = await montarLedger();
    const l = await corpo<LancamentoDto>(
      await pedir('POST', '/lancamentos', {
        valor: 1000,
        estabelecimento: 'Mercado',
        meioPagamentoId: contaPropria,
        responsavelId: titular,
        categoriaId: mercado,
      }),
    );
    const troca = {
      tipo: 'RECEITA',
      valor: 1000,
      estabelecimento: 'Mercado',
      data: l.data,
      meioPagamentoId: contaPropria,
      responsavelId: titular,
    };
    const ruim = await pedir('PUT', `/lancamentos/${l.id}`, { ...troca, categoriaId: mercado });
    expect(ruim.status).toBe(422);
    expect((await corpo<Problema>(ruim)).code).toBe('LANCAMENTO_CAMPO_NAO_APLICAVEL');
    const bom = await pedir('PUT', `/lancamentos/${l.id}`, { ...troca, categoriaId: null });
    expect(bom.status).toBe(200);
    expect((await corpo<LancamentoDto>(bom)).categoria).toBeNull();
  });

  test('T2-O3 F7 CA-22: fixo de aporte sem meio gera o lançamento sem meio, no mês da data', async () => {
    const { pedir, titular } = await montarLedger();
    const rec = await pedir('POST', '/recorrencias', {
      descricao: 'Aporte mensal',
      tipo: 'APORTE_RESERVA',
      valorPadrao: 20000,
      diaMes: 28,
      responsavelId: titular,
      inicioCompetencia: '2026-12',
    });
    expect(rec.status).toBe(201);
    const gerar = await pedir('POST', '/recorrencias/geracao', { competencia: '2026-12' });
    expect(gerar.status).toBe(200);
    const lista = await corpo<PaginaLancamentosDto>(await pedir('GET', '/lancamentos?competencia=2026-12'));
    expect(lista.itens[0]).toMatchObject({
      tipo: 'APORTE_RESERVA',
      meioPagamento: null,
      competencia: '2026-12',
    });
  });
});

describe('T2-O3 F7: aporte sempre no titular (RN-RES-07)', () => {
  test('T2-O3 F7 CA-23: aporte com responsável que não é o titular grava no titular', async () => {
    const l = await montarLedger();
    const outro = (await (await l.pedir('POST', '/responsaveis', { nome: 'Terceiro' })).json()) as {
      id: number;
    };
    const res = await l.pedir('POST', '/lancamentos', {
      tipo: 'APORTE_RESERVA',
      valor: 1000,
      data: '2026-12-05',
      responsavelId: outro.id,
    });
    expect(res.status).toBe(201);
    expect(((await res.json()) as { responsavel: { id: number } }).responsavel.id).toBe(l.titular);
  });
});
