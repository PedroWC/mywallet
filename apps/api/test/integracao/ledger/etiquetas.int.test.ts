import { describe, expect, test } from 'bun:test';
import type { EtiquetaResumoDto, LancamentoDto, TokenApiCriadoDto } from '@extrato/shared';
import { pedirComo } from '../../support/isolamento';
import { montarLedger } from '../../support/ledger-http';
import { atribuirPlano } from '../../support/planos';

const corpo = async <T>(res: Response) => (await res.json()) as T;
type Problema = { code: string };

async function cenario() {
  const l = await montarLedger();
  const base = (extra: Record<string, unknown> = {}) => ({
    valor: 10000,
    estabelecimento: `Compra ${crypto.randomUUID().slice(0, 6)}`,
    data: '2026-12-05',
    meioPagamentoId: l.contaPropria,
    responsavelId: l.titular,
    ...extra,
  });
  const criar = (extra: Record<string, unknown> = {}) => l.pedir('POST', '/lancamentos', base(extra));
  const etiqueta = async (nome: string) =>
    (await corpo<EtiquetaResumoDto>(await l.pedir('POST', '/etiquetas', { nome }))).id;
  const resumo = async () =>
    (await corpo<{ itens: EtiquetaResumoDto[] }>(await l.pedir('GET', '/etiquetas'))).itens;
  return { ...l, base, criar, etiqueta, resumo };
}

describe('T2-O3 #8: cadastro de etiquetas', () => {
  test('T2-O3 #8 CA-E01: cria → 201 e aparece com quantidade 0 e total 0', async () => {
    const c = await cenario();
    const res = await c.pedir('POST', '/etiquetas', { nome: 'Viagem Bonito' });
    expect(res.status).toBe(201);
    const itens = await c.resumo();
    expect(itens).toEqual([{ id: expect.any(Number), nome: 'Viagem Bonito', quantidade: 0, total: 0 }]);
  });

  test('T2-O3 #8 CA-E02: nome repetido (caixa, acento, espaços) → 409 ETIQUETA_NOME_REPETIDO', async () => {
    const c = await cenario();
    await c.etiqueta('Viagem Bonito');
    for (const nome of ['viagem bonito', 'Viagem  Bônito']) {
      const res = await c.pedir('POST', '/etiquetas', { nome });
      expect(res.status).toBe(409);
      expect((await corpo<Problema>(res)).code).toBe('ETIQUETA_NOME_REPETIDO');
    }
  });

  test('T2-O4 CA-P17: a etiqueta além do limite do plano → 422 COTA_EXCEDIDA (o teto fixo de 200 virou limite do plano)', async () => {
    const c = await cenario();
    await atribuirPlano(c.pool, c.u.id, { etiquetas: 2 });
    expect((await c.pedir('POST', '/etiquetas', { nome: 'Um' })).status).toBe(201);
    expect((await c.pedir('POST', '/etiquetas', { nome: 'Dois' })).status).toBe(201);
    const res = await c.pedir('POST', '/etiquetas', { nome: 'Tres' });
    expect(res.status).toBe(422);
    expect((await corpo<Problema>(res)).code).toBe('COTA_EXCEDIDA');
  });

  test('T2-O3 #8: renomear (e para o nome de outra → 409) e nome inválido → 400', async () => {
    const c = await cenario();
    const a = await c.etiqueta('Casa');
    await c.etiqueta('Carro');
    const ok = await c.pedir('PATCH', `/etiquetas/${a}`, { nome: 'Casa nova' });
    expect(ok.status).toBe(200);
    expect((await c.pedir('PATCH', `/etiquetas/${a}`, { nome: 'carro' })).status).toBe(409);
    expect((await c.pedir('PATCH', `/etiquetas/${a}`, { nome: 'Casa nova' })).status).toBe(200);
    expect((await c.pedir('POST', '/etiquetas', { nome: '   ' })).status).toBe(400);
    expect((await c.pedir('POST', '/etiquetas', { nome: '?' })).status).toBe(400);
  });
});

describe('T2-O3 #8: etiquetar lançamentos', () => {
  test('T2-O3 #8 CA-E04: total = despesa − estorno, valor inteiro, mesmo com divisão', async () => {
    const c = await cenario();
    const mae = (await corpo<{ id: number }>(await c.pedir('POST', '/responsaveis', { nome: 'Mãe' }))).id;
    const e = await c.etiqueta('Viagem');
    const dividida = await c.criar({
      valor: 10001,
      etiquetaIds: [e],
      divisao: [
        { responsavelId: c.titular, valor: 5001 },
        { responsavelId: mae, valor: 5000 },
      ],
    });
    expect(dividida.status).toBe(201);
    expect((await c.criar({ tipo: 'ESTORNO', valor: 3001, etiquetaIds: [e] })).status).toBe(201);
    expect(
      (await c.criar({ tipo: 'RECEITA', valor: 99900, categoriaId: null, etiquetaIds: [e] })).status,
    ).toBe(201);
    const [r] = await c.resumo();
    expect(r).toMatchObject({ quantidade: 3, total: 7000 });
  });

  test('T2-O3 #8 CA-E05: 11 etiquetas → 400/422; 10 → ok; editar mantém, [] limpa', async () => {
    const c = await cenario();
    const ids: number[] = [];
    for (let i = 0; i < 11; i++) ids.push(await c.etiqueta(`Etq ${i}`));
    const demais = await c.criar({ etiquetaIds: ids });
    expect([400, 422]).toContain(demais.status);
    const dez = await corpo<LancamentoDto>(await c.criar({ etiquetaIds: ids.slice(0, 10) }));
    expect(dez.etiquetas).toHaveLength(10);

    const putBase = {
      tipo: dez.tipo,
      valor: dez.valor,
      estabelecimento: dez.estabelecimento,
      data: dez.data,
      meioPagamentoId: c.contaPropria,
      responsavelId: c.titular,
    };
    const mantem = await corpo<LancamentoDto>(await c.pedir('PUT', `/lancamentos/${dez.id}`, putBase));
    expect(mantem.etiquetas).toHaveLength(10);
    const limpo = await corpo<LancamentoDto>(
      await c.pedir('PUT', `/lancamentos/${dez.id}`, { ...putBase, etiquetaIds: [] }),
    );
    expect(limpo.etiquetas).toEqual([]);
  });

  test('T2-O3 #8 CA-E08: filtro por etiqueta traz só os etiquetados e o total bate', async () => {
    const c = await cenario();
    const e = await c.etiqueta('Reforma');
    await c.criar({ valor: 2500, etiquetaIds: [e] });
    await c.criar({ valor: 4000, etiquetaIds: [e] });
    await c.criar({ valor: 9999 });
    const lista = await corpo<{
      itens: LancamentoDto[];
      totais: { saidas: number };
    }>(await c.pedir('GET', `/lancamentos?etiquetaId=${e}`));
    expect(lista.itens).toHaveLength(2);
    expect(lista.totais.saidas).toBe(6500);
    expect((await c.resumo())[0]?.total).toBe(6500);
  });

  test('T2-O3 #8 CA-E09: excluir a etiqueta mantém os lançamentos e tira só o vínculo', async () => {
    const c = await cenario();
    const e = await c.etiqueta('Temporária');
    const l = await corpo<LancamentoDto>(await c.criar({ etiquetaIds: [e] }));
    expect((await c.pedir('DELETE', `/etiquetas/${e}`)).status).toBe(204);
    const depois = await corpo<LancamentoDto>(await c.pedir('GET', `/lancamentos/${l.id}`));
    expect(depois.etiquetas).toEqual([]);
    expect(depois.valor).toBe(10000);
  });

  test('T2-O3 #8 CA-E10: lote etiqueta e remove sem alterar valor, competência nem conferência', async () => {
    const c = await cenario();
    const e = await c.etiqueta('Lote');
    const a = await corpo<LancamentoDto>(await c.criar({}));
    const b = await corpo<LancamentoDto>(await c.criar({ valor: 777 }));
    const marcar = await c.pedir('PUT', '/lancamentos/lote', { ids: [a.id, b.id], etiquetarComId: e });
    expect(marcar.status).toBe(200);
    const aposMarcar = await corpo<LancamentoDto>(await c.pedir('GET', `/lancamentos/${a.id}`));
    expect(aposMarcar.etiquetas.map((x) => x.id)).toEqual([e]);
    expect({ v: aposMarcar.valor, c: aposMarcar.competencia, k: aposMarcar.conferido }).toEqual({
      v: a.valor,
      c: a.competencia,
      k: a.conferido,
    });
    // repetir não duplica
    expect((await c.pedir('PUT', '/lancamentos/lote', { ids: [a.id], etiquetarComId: e })).status).toBe(200);
    expect((await c.resumo())[0]?.quantidade).toBe(2);
    expect(
      (await c.pedir('PUT', '/lancamentos/lote', { ids: [a.id, b.id], removerEtiquetaId: e })).status,
    ).toBe(200);
    expect((await c.resumo())[0]?.quantidade).toBe(0);
  });

  test('T2-O3 #8: lote recusa lançamento que passaria de 10 etiquetas (tudo ou nada)', async () => {
    const c = await cenario();
    const ids: number[] = [];
    for (let i = 0; i < 11; i++) ids.push(await c.etiqueta(`Lim ${i}`));
    const cheio = await corpo<LancamentoDto>(await c.criar({ etiquetaIds: ids.slice(0, 10) }));
    const res = await c.pedir('PUT', '/lancamentos/lote', { ids: [cheio.id], etiquetarComId: ids[10] });
    expect(res.status).toBe(422);
    expect((await corpo<Problema>(res)).code).toBe('ETIQUETA_LIMITE');
  });
});

describe('T2-O3 #8: isolamento, agente e banco', () => {
  test('T2-O3 #8 CA-E06 e CA-E07: etiqueta alheia → 404 igual ao inexistente; B só vê as dele', async () => {
    const c = await cenario();
    const b = await c.novoUsuario('Bruno Etiquetas');
    const deB = (await corpo<EtiquetaResumoDto>(await b.pedir('POST', '/etiquetas', { nome: 'Do Bruno' })))
      .id;
    const alheia = await c.criar({ etiquetaIds: [deB] });
    const inexistente = await c.criar({ etiquetaIds: [999999] });
    expect(alheia.status).toBe(404);
    expect(inexistente.status).toBe(404);
    const semRastro = async (r: Response) => {
      const {
        request_id: _a,
        requestId: _b,
        instance: _c,
        ...resto
      } = (await r.json()) as Record<string, unknown>;
      return resto;
    };
    expect(await semRastro(alheia)).toEqual(await semRastro(inexistente));
    const nada = await corpo<{ itens: LancamentoDto[] }>(await c.pedir('GET', '/lancamentos?texto=Compra'));
    expect(nada.itens).toHaveLength(0);

    const minha = await c.etiqueta('Minha');
    expect((await b.pedir('PATCH', `/etiquetas/${minha}`, { nome: 'Roubada' })).status).toBe(404);
    expect((await b.pedir('DELETE', `/etiquetas/${minha}`)).status).toBe(404);
    // Lançamento do próprio B: o 404 vem da etiqueta alheia, não do lançamento.
    const doB = (
      await corpo<LancamentoDto>(
        await b.pedir('POST', '/lancamentos', {
          valor: 100,
          estabelecimento: 'Do Bruno',
          data: '2026-12-05',
          meioPagamentoId: b.contaPropria,
          responsavelId: b.titular,
        }),
      )
    ).id;
    for (const campo of ['etiquetarComId', 'removerEtiquetaId']) {
      expect((await b.pedir('PUT', '/lancamentos/lote', { ids: [doB], [campo]: minha })).status).toBe(404);
    }
    const listaB = await corpo<{ itens: EtiquetaResumoDto[] }>(await b.pedir('GET', '/etiquetas'));
    expect(listaB.itens.map((x) => x.id)).toEqual([deB]);
    expect((await c.resumo()).map((x) => x.nome)).toEqual(['Minha']);
  });

  test('T2-O3 #8 CA-E12: token de API → 401 em /etiquetas; o agente não etiqueta (422)', async () => {
    const c = await cenario();
    const t = await corpo<TokenApiCriadoDto>(
      await c.pedir('POST', '/tokens-api', {
        nome: 'Agente',
        validadeDias: 30,
        escopos: ['lancamentos:criar'],
      }),
    );
    expect((await pedirComo(c.app, t.token, { metodo: 'GET', caminho: '/etiquetas' })).status).toBe(401);
    const e = await c.etiqueta('Agente');
    const res = await pedirComo(c.app, t.token, {
      metodo: 'POST',
      caminho: '/agente/lancamentos',
      corpo: {
        valor: 1000,
        estabelecimento: 'Agente etiqueta',
        meioPagamentoId: c.contaPropria,
        responsavelId: c.titular,
        etiquetaIds: [e],
      },
    });
    expect(res.status).toBe(422);
  });

  test('T2-O3 #8: id de etiqueta acima de int4 → 400, não 500', async () => {
    const c = await cenario();
    const res = await c.criar({ etiquetaIds: [2147483648] });
    expect(res.status).toBe(400);
  });

  test('T2-O3 #8 CA-E13: o banco recusa vínculo que mistura usuários', async () => {
    const c = await cenario();
    const l = await corpo<LancamentoDto>(await c.criar({}));
    const b = await c.novoUsuario('Bruno Etiquetas 2');
    const deB = (await corpo<EtiquetaResumoDto>(await b.pedir('POST', '/etiquetas', { nome: 'B' }))).id;
    await expect(
      c.pool.query(
        'INSERT INTO lancamento_etiqueta (usuario_id, lancamento_id, etiqueta_id) VALUES ($1, $2, $3)',
        [c.u.id, l.id, deB],
      ),
    ).rejects.toThrow(/fk_letq_etiqueta/);
    await expect(
      c.pool.query(
        'INSERT INTO lancamento_etiqueta (usuario_id, lancamento_id, etiqueta_id) VALUES ($1, $2, $3)',
        [b.u.id, l.id, deB],
      ),
    ).rejects.toThrow(/fk_letq_lancamento/);
  });

  test('T2-O3 #8: excluir o lançamento remove só o vínculo; a etiqueta fica', async () => {
    const c = await cenario();
    const e = await c.etiqueta('Fica');
    const l = await corpo<LancamentoDto>(await c.criar({ etiquetaIds: [e] }));
    expect((await c.pedir('DELETE', `/lancamentos/${l.id}`)).status).toBe(204);
    expect(await c.resumo()).toEqual([{ id: e, nome: 'Fica', quantidade: 0, total: 0 }]);
  });
});

describe('T2-O3 #8 RN-ETQ-05: etiquetar não altera os totais do mês', () => {
  test('T2-O3 #8 CA-E10: o resumo do mês é o mesmo antes e depois de etiquetar', async () => {
    const c = await cenario();
    const a = await corpo<LancamentoDto>(await c.criar({ valor: 4590 }));
    await c.criar({ valor: 1000, tipo: 'ESTORNO' });
    const resumo = async () => (await c.pedir('GET', '/mes/resumo?competencia=2026-12')).json();
    const antes = await resumo();
    const e = await c.etiqueta('Sem efeito');
    await c.pedir('PUT', '/lancamentos/lote', { ids: [a.id], etiquetarComId: e });
    expect(await resumo()).toEqual(antes);
  });
});
