import { describe, expect, test } from 'bun:test';
import type { LancamentoDto, ResumoMesDto, TokenApiCriadoDto } from '@extrato/shared';
import { pedirComo } from '../../support/isolamento';
import { montarLedger } from '../../support/ledger-http';

const corpo = async <T>(res: Response) => (await res.json()) as T;
type Problema = { code: string };

async function cenario() {
  const l = await montarLedger();
  const mae = (await corpo<{ id: number }>(await l.pedir('POST', '/responsaveis', { nome: 'Mãe' }))).id;
  const tio = (await corpo<{ id: number }>(await l.pedir('POST', '/responsaveis', { nome: 'Tio' }))).id;
  const base = (extra: Record<string, unknown> = {}) => ({
    valor: 10000,
    estabelecimento: `Compra ${crypto.randomUUID().slice(0, 6)}`,
    data: '2026-12-05',
    meioPagamentoId: l.contaPropria,
    responsavelId: l.titular,
    ...extra,
  });
  const criar = (extra: Record<string, unknown> = {}) => l.pedir('POST', '/lancamentos', base(extra));
  const metade = [
    { responsavelId: l.titular, valor: 5000 },
    { responsavelId: mae, valor: 5000 },
  ];
  return { ...l, mae, tio, base, criar, metade };
}

/** T2-O3 #10: divisão de um lançamento entre responsáveis (spec-divisao-de-lancamento.md). */
describe('T2-O3 #10: criar, editar e desfazer a divisão', () => {
  test('T2-O3 #10 CA-D01: R$ 100,00 dividido 50/50 → 201 e o DTO traz a divisão', async () => {
    const c = await cenario();
    const res = await c.criar({ divisao: c.metade });
    expect(res.status).toBe(201);
    const l = await corpo<LancamentoDto>(res);
    expect(l.valor).toBe(10000);
    expect(l.divisao).toEqual([
      { responsavelId: c.titular, nome: expect.any(String), valor: 5000 },
      { responsavelId: c.mae, nome: 'Mãe', valor: 5000 },
    ]);
    const lido = await corpo<LancamentoDto>(await c.pedir('GET', `/lancamentos/${l.id}`));
    expect(lido.divisao).toHaveLength(2);
  });

  test('T2-O3 #10 CA-D02: soma diferente do valor → 422 DIVISAO_SOMA_INVALIDA e nada é gravado', async () => {
    const c = await cenario();
    const estab = 'Soma errada';
    const res = await c.criar({
      estabelecimento: estab,
      divisao: [
        { responsavelId: c.titular, valor: 5000 },
        { responsavelId: c.mae, valor: 4999 },
      ],
    });
    expect(res.status).toBe(422);
    expect((await corpo<Problema>(res)).code).toBe('DIVISAO_SOMA_INVALIDA');
    const lista = await corpo<{ itens: LancamentoDto[] }>(
      await c.pedir('GET', '/lancamentos?texto=Soma+errada'),
    );
    expect(lista.itens).toHaveLength(0);
  });

  test('T2-O3 #10 CA-D05 e CA-D13: responsável de outro usuário ou inexistente → 404 igual', async () => {
    const c = await cenario();
    const b = await c.novoUsuario('Bruno Divisão');
    const alheio = (await corpo<{ id: number }>(await b.pedir('POST', '/responsaveis', { nome: 'Alheio' })))
      .id;
    const com = (id: number) => ({
      divisao: [
        { responsavelId: c.titular, valor: 5000 },
        { responsavelId: id, valor: 5000 },
      ],
    });
    const deOutro = await c.criar(com(alheio));
    const inexistente = await c.criar(com(999999));
    expect(deOutro.status).toBe(404);
    expect(inexistente.status).toBe(404);
    const semId = async (r: Response) => {
      const { request_id: _, ...resto } = await corpo<Record<string, unknown>>(r);
      return resto;
    };
    expect(await semId(deOutro)).toEqual(await semId(inexistente));
  });

  test('T2-O3 #10 CA-D06 / CA-D16 / CA-D18: repetido, menos de dois e principal ausente', async () => {
    const c = await cenario();
    const r1 = await c.criar({
      divisao: [
        { responsavelId: c.mae, valor: 5000 },
        { responsavelId: c.mae, valor: 5000 },
      ],
    });
    expect((await corpo<Problema>(r1)).code).toBe('DIVISAO_RESPONSAVEL_REPETIDO');
    const r2 = await c.criar({ divisao: [{ responsavelId: c.titular, valor: 10000 }] });
    expect((await corpo<Problema>(r2)).code).toBe('DIVISAO_MINIMO_DOIS');
    const r3 = await c.criar({
      divisao: [
        { responsavelId: c.mae, valor: 5000 },
        { responsavelId: c.tio, valor: 5000 },
      ],
    });
    expect(r3.status).toBe(422);
    expect((await corpo<Problema>(r3)).code).toBe('DIVISAO_PRINCIPAL_AUSENTE');
  });

  test('T2-O3 #10 CA-D17: responsável inativo não entra na divisão', async () => {
    const c = await cenario();
    expect((await c.pedir('POST', `/responsaveis/${c.tio}/inativar`)).status).toBeLessThan(300);
    const res = await c.criar({
      divisao: [
        { responsavelId: c.titular, valor: 5000 },
        { responsavelId: c.tio, valor: 5000 },
      ],
    });
    expect(res.status).toBe(422);
    expect((await corpo<Problema>(res)).code).toBe('CADASTRO_INATIVO');
  });

  test('T2-O3 #10 CA-D07: desfazer devolve o lançamento ao principal com o valor inteiro', async () => {
    const c = await cenario();
    const l = await corpo<LancamentoDto>(await c.criar({ divisao: c.metade }));
    const put = (extra: Record<string, unknown>) =>
      c.pedir('PUT', `/lancamentos/${l.id}`, {
        tipo: 'DESPESA',
        valor: 10000,
        estabelecimento: l.estabelecimento,
        data: l.data,
        meioPagamentoId: c.contaPropria,
        responsavelId: c.titular,
        ...extra,
      });
    // Sem `divisao` a divisão gravada continua.
    expect((await corpo<LancamentoDto>(await put({ observacao: 'sem mexer' }))).divisao).toHaveLength(2);
    const desfeito = await corpo<LancamentoDto>(await put({ divisao: [] }));
    expect(desfeito.divisao).toEqual([]);
    expect(desfeito.responsavel.id).toBe(c.titular);
    const pagina = await corpo<ResumoMesDto>(await c.pedir('GET', '/mes/resumo?competencia=2026-12'));
    const porResp = pagina.porResponsavel.find((r) => r.id === c.titular);
    expect(porResp?.total).toBeGreaterThanOrEqual(10000);
  });

  test('editar o valor sem reenviar a divisão → 422 DIVISAO_SOMA_INVALIDA; reenviando, vale', async () => {
    const c = await cenario();
    const l = await corpo<LancamentoDto>(await c.criar({ divisao: c.metade }));
    const put = (extra: Record<string, unknown>) =>
      c.pedir('PUT', `/lancamentos/${l.id}`, {
        tipo: 'DESPESA',
        valor: 12000,
        estabelecimento: l.estabelecimento,
        data: l.data,
        meioPagamentoId: c.contaPropria,
        responsavelId: c.titular,
        ...extra,
      });
    const ruim = await put({});
    expect(ruim.status).toBe(422);
    expect((await corpo<Problema>(ruim)).code).toBe('DIVISAO_SOMA_INVALIDA');
    const bom = await put({
      divisao: [
        { responsavelId: c.titular, valor: 6000 },
        { responsavelId: c.mae, valor: 6000 },
      ],
    });
    expect(bom.status).toBe(200);
  });

  test('T2-O3 #10 CA-D20: receita e aporte com divisão → 422 CAMPO_NAO_APLICAVEL; estorno aceita', async () => {
    const c = await cenario();
    const r = await c.criar({ tipo: 'RECEITA', divisao: c.metade });
    expect(r.status).toBe(422);
    expect((await corpo<Problema>(r)).code).toBe('LANCAMENTO_CAMPO_NAO_APLICAVEL');
    const a = await c.pedir('POST', '/lancamentos', {
      tipo: 'APORTE_RESERVA',
      valor: 100,
      divisao: c.metade,
    });
    expect(a.status).toBe(422);
    expect((await c.criar({ tipo: 'ESTORNO', divisao: c.metade })).status).toBe(201);
  });

  test('T2-O3 #10 CA-D23: o agente não divide', async () => {
    const c = await cenario();
    const a = await c.novoUsuario('Ana Agente Divisão');
    const mae = (await corpo<{ id: number }>(await a.pedir('POST', '/responsaveis', { nome: 'Mãe A' }))).id;
    const t = await corpo<TokenApiCriadoDto>(
      await a.pedir('POST', '/tokens-api', {
        nome: 'Agente',
        validadeDias: 30,
        escopos: ['lancamentos:criar'],
      }),
    );
    const res = await pedirComo(c.app, t.token, {
      metodo: 'POST',
      caminho: '/agente/lancamentos',
      corpo: {
        valor: 10000,
        estabelecimento: 'Agente divide',
        meioPagamentoId: a.contaPropria,
        responsavelId: a.titular,
        divisao: [
          { responsavelId: a.titular, valor: 5000 },
          { responsavelId: mae, valor: 5000 },
        ],
      },
    });
    expect(res.status).toBe(422);
  });

  test('T2-O3 #10 CA-D13: outro usuário não lê, edita nem desfaz a divisão (404)', async () => {
    const c = await cenario();
    const l = await corpo<LancamentoDto>(await c.criar({ divisao: c.metade }));
    const b = await c.novoUsuario('Bruno Divisão 2');
    expect((await b.pedir('GET', `/lancamentos/${l.id}`)).status).toBe(404);
    expect(
      (
        await b.pedir('PUT', `/lancamentos/${l.id}`, {
          tipo: 'DESPESA',
          valor: 10000,
          estabelecimento: 'x',
          data: '2026-12-05',
          meioPagamentoId: b.contaPropria,
          responsavelId: b.titular,
          divisao: [],
        })
      ).status,
    ).toBe(404);
  });

  test('T2-O3 #10 CA-D22: o banco recusa divisão que mistura usuários', async () => {
    const c = await cenario();
    const l = await corpo<LancamentoDto>(await c.criar({}));
    const b = await c.novoUsuario('Bruno Divisão 3');
    const deB = (await corpo<{ id: number }>(await b.pedir('POST', '/responsaveis', { nome: 'Do B' }))).id;
    await expect(
      c.pool.query(
        'INSERT INTO lancamento_divisao (usuario_id, lancamento_id, responsavel_id, valor) VALUES ($1, $2, $3, 1)',
        [c.u.id, l.id, deB],
      ),
    ).rejects.toThrow(/fk_ldiv_responsavel/);
    await expect(
      c.pool.query(
        'INSERT INTO lancamento_divisao (usuario_id, lancamento_id, responsavel_id, valor) VALUES ($1, $2, $3, 1)',
        [b.u.id, l.id, deB],
      ),
    ).rejects.toThrow(/fk_ldiv_lancamento/);
  });
});

describe('T2-O3 #10: totais por responsável e saldo a receber usam a parte (RN-DIV-03)', () => {
  test('T2-O3 #10 CA-D08: o terceiro deve só a parte dele; o estorno proporcional abate (CA-D21)', async () => {
    const c = await cenario();
    expect((await c.criar({ divisao: c.metade })).status).toBe(201);
    const saldo = async () =>
      (
        await corpo<{ itens: { responsavel: { id: number }; saldo: number }[] }>(
          await c.pedir('GET', '/a-receber'),
        )
      ).itens.find((i) => i.responsavel.id === c.mae)?.saldo;
    expect(await saldo()).toBe(5000);
    // Estorno de R$ 40,00 dividido na mesma proporção: a Mãe fica devendo 30,00.
    const e = await c.criar({
      tipo: 'ESTORNO',
      valor: 4000,
      estabelecimento: 'Estorno parcial',
      divisao: [
        { responsavelId: c.titular, valor: 2000 },
        { responsavelId: c.mae, valor: 2000 },
      ],
    });
    expect(e.status).toBe(201);
    expect(await saldo()).toBe(3000);
  });

  test('T2-O3 #10 CA-D08/CA-D09: extrato do responsável mostra a parte; o resumo só conta a parte do titular quando terceiros ficam fora', async () => {
    const c = await cenario();
    const l = await corpo<LancamentoDto>(
      await c.criar({ estabelecimento: 'Jantar dividido', divisao: c.metade }),
    );
    const extrato = await corpo<{ movimentos: { id: number; valor: number }[] }>(
      await c.pedir('GET', `/a-receber/${c.mae}`),
    );
    expect(extrato.movimentos.find((m) => m.id === l.id)?.valor).toBe(5000);

    const resumo = await corpo<ResumoMesDto>(await c.pedir('GET', '/mes/resumo?competencia=2026-12'));
    // Padrão: terceiros fora do saldo; só os R$ 50,00 do titular entram nas despesas.
    expect(resumo.despesas).toBe(5000);
    expect(resumo.porResponsavel.find((r) => r.id === c.mae)?.total).toBe(5000);
    expect(resumo.porMeio[0]?.total).toBe(10000);

    const prefs = await corpo<Record<string, unknown>>(await c.pedir('GET', '/preferencias'));
    await c.pedir('PUT', '/preferencias', { ...prefs, incluirTerceirosNoSaldo: true });
    const incluindo = await corpo<ResumoMesDto>(await c.pedir('GET', '/mes/resumo?competencia=2026-12'));
    expect(incluindo.despesas).toBe(10000);
  });

  test('T2-O3 #10 CA-D19: dividir não muda competência, total do mês nem o valor do lançamento', async () => {
    const c = await cenario();
    const l = await corpo<LancamentoDto>(await c.criar({ estabelecimento: 'Antes e depois' }));
    const antes = await corpo<ResumoMesDto>(await c.pedir('GET', '/mes/resumo?competencia=2026-12'));
    await c.pedir('PUT', `/lancamentos/${l.id}`, {
      tipo: 'DESPESA',
      valor: 10000,
      estabelecimento: 'Antes e depois',
      data: l.data,
      meioPagamentoId: c.contaPropria,
      responsavelId: c.titular,
      divisao: c.metade,
    });
    const depois = await corpo<LancamentoDto>(await c.pedir('GET', `/lancamentos/${l.id}`));
    expect(depois).toMatchObject({ competencia: l.competencia, valor: l.valor });
    const resumo = await corpo<ResumoMesDto>(await c.pedir('GET', '/mes/resumo?competencia=2026-12'));
    expect(resumo.porMeio).toEqual(antes.porMeio);
    expect(resumo.porCategoria).toEqual(antes.porCategoria);
  });

  test('excluir o lançamento remove a divisão em cascata (RN-DIV-07)', async () => {
    const c = await cenario();
    const l = await corpo<LancamentoDto>(await c.criar({ divisao: c.metade }));
    expect((await c.pedir('DELETE', `/lancamentos/${l.id}`)).status).toBeLessThan(300);
    expect(
      await c.contar('SELECT count(*)::int AS n FROM lancamento_divisao WHERE lancamento_id = :id', {
        id: l.id,
      }),
    ).toBe(0);
  });

  test('edição em lote: trocar o responsável de um lançamento dividido → 422 LANCAMENTO_DIVIDIDO', async () => {
    const c = await cenario();
    const l = await corpo<LancamentoDto>(await c.criar({ divisao: c.metade }));
    const res = await c.pedir('PUT', '/lancamentos/lote', { ids: [l.id], responsavelId: c.tio });
    expect(res.status).toBe(422);
    expect((await corpo<Problema>(res)).code).toBe('LANCAMENTO_DIVIDIDO');
  });
});
