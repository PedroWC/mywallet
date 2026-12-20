import { describe, expect, test } from 'bun:test';
import type { LancamentoDto } from '@extrato/shared';
import { montarLedger } from '../../support/ledger-http';

// Funcionalidade 8, F2: abastecimento no lançamento (RN-VEI-02..04; CA-03..CA-10, CA-21).
type Problema = { code: string; detail?: string; erros?: { campo: string }[] };
const json = async <T>(res: Response) => (await res.json()) as T;

async function montar(opcoes: { fechada?: () => boolean } = {}) {
  const l = await montarLedger({
    faturaFechada: () => ({
      emFaturaFechada: async () => opcoes.fechada?.() ?? false,
      emFaturaFechadaVarios: async (ids: number[]) => (opcoes.fechada?.() ? new Set(ids) : new Set()),
      travarEVerificar: async (ids: number[]) => (opcoes.fechada?.() ? new Set(ids) : new Set()),
    }),
  });
  const veiculo = async (nome = `Carro ${crypto.randomUUID().slice(0, 6)}`, combustivelPadrao = 'GASOLINA') =>
    (await json<{ id: number }>(await l.pedir('POST', '/veiculos', { nome, combustivelPadrao }))).id;
  const gasolina = (
    await json<{ id: number }>(await l.pedir('POST', '/categorias', { nome: 'Gasolina', combustivel: true }))
  ).id;
  const base = (extra: object = {}) => ({
    valor: 20000,
    estabelecimento: `Posto ${crypto.randomUUID().slice(0, 6)}`,
    data: '2026-12-05',
    meioPagamentoId: l.contaPropria,
    responsavelId: l.titular,
    categoriaId: gasolina,
    ...extra,
  });
  const abast = (veiculoId: number, extra: object = {}) => ({
    veiculoId,
    odometroKm: 45000,
    precoLitro: 5899,
    ...extra,
  });
  const criar = (corpo: object, chave?: string) =>
    l.pedir('POST', '/lancamentos', corpo, chave ? { 'Idempotency-Key': chave } : {});
  const linhas = async () =>
    l.contar('SELECT count(*)::int AS n FROM abastecimento WHERE usuario_id = :u', { u: l.u.id });
  return { ...l, veiculo, gasolina, base, abast, criar, linhas };
}

describe('abastecimento no lançamento (F2)', () => {
  test('CA-04: despesa de combustível sem veículo é gravada normalmente, sem linha em abastecimento', async () => {
    const m = await montar();
    const res = await m.criar(m.base());
    expect(res.status).toBe(201);
    expect((await json<LancamentoDto>(res)).abastecimento).toBeNull();
    expect(await m.linhas()).toBe(0);
  });

  test('CA-05: com veículo, km 45.000 e preço 5,899 em R$ 200,00, os litros são 33,904 e é tanque cheio', async () => {
    const m = await montar();
    const v = await m.veiculo('Civic', 'ETANOL');
    const res = await m.criar(m.base({ abastecimento: m.abast(v) }));
    expect(res.status).toBe(201);
    const l = await json<LancamentoDto>(res);
    expect(l.abastecimento).toEqual({
      veiculo: { id: v, nome: 'Civic' },
      odometroKm: 45000,
      precoLitro: 5899,
      litros: 33904,
      combustivel: 'ETANOL',
      tanqueCheio: true,
    });
    const lido = await json<LancamentoDto>(await m.pedir('GET', `/lancamentos/${l.id}`));
    expect(lido.abastecimento?.litros).toBe(33904);
  });

  test('CA-06: litros informados prevalecem sobre o derivado', async () => {
    const m = await montar();
    const v = await m.veiculo();
    const l = await json<LancamentoDto>(
      await m.criar(m.base({ abastecimento: m.abast(v, { litros: 33900, tanqueCheio: false }) })),
    );
    expect(l.abastecimento).toMatchObject({ litros: 33900, tanqueCheio: false });
  });

  test('CA-03: veículo inativo recusa novo abastecimento (422 VEICULO_INATIVO); o existente continua visível', async () => {
    const m = await montar();
    const v = await m.veiculo();
    const existente = await json<LancamentoDto>(await m.criar(m.base({ abastecimento: m.abast(v) })));
    await m.pedir('POST', `/veiculos/${v}/inativar`);
    const res = await m.criar(
      m.base({ data: '2026-12-08', abastecimento: m.abast(v, { odometroKm: 45500 }) }),
    );
    expect(res.status).toBe(422);
    expect((await json<Problema>(res)).code).toBe('VEICULO_INATIVO');
    const lido = await json<LancamentoDto>(await m.pedir('GET', `/lancamentos/${existente.id}`));
    expect(lido.abastecimento?.veiculo.id).toBe(v);
  });

  test('CA-07: km menor que o do abastecimento anterior, em data posterior, é 422; entre os vizinhos é aceito', async () => {
    const m = await montar();
    const v = await m.veiculo();
    await m.criar(m.base({ data: '2026-12-01', abastecimento: m.abast(v, { odometroKm: 45000 }) }));
    await m.criar(m.base({ data: '2026-12-10', abastecimento: m.abast(v, { odometroKm: 45600 }) }));
    const contarLanc = () =>
      m.contar('SELECT count(*)::int AS n FROM lancamento WHERE usuario_id = :u', { u: m.u.id });
    const antes = await contarLanc();

    const ruim = await m.criar(
      m.base({ data: '2026-12-20', abastecimento: m.abast(v, { odometroKm: 45300 }) }),
    );
    expect(ruim.status).toBe(422);
    const p = await json<Problema & { detail: string }>(ruim);
    expect(p.code).toBe('ODOMETRO_INCOERENTE');
    expect(p.detail).toContain('45.600');
    // Rollback: o lançamento da tentativa recusada não ficou gravado (RNF-20).
    expect(await contarLanc()).toBe(antes);

    const bom = await m.criar(
      m.base({ data: '2026-12-05', abastecimento: m.abast(v, { odometroKm: 45300 }) }),
    );
    expect(bom.status).toBe(201);
  });

  test('o odômetro é por veículo: outro carro pode ter km menor', async () => {
    const m = await montar();
    const a = await m.veiculo();
    const b = await m.veiculo();
    await m.criar(m.base({ data: '2026-12-01', abastecimento: m.abast(a, { odometroKm: 90000 }) }));
    const res = await m.criar(
      m.base({ data: '2026-12-02', abastecimento: m.abast(b, { odometroKm: 1000 }) }),
    );
    expect(res.status).toBe(201);
  });

  test('CA-08: receita, estorno e aporte com abastecimento são 422 ABASTECIMENTO_NAO_APLICAVEL', async () => {
    const m = await montar();
    const v = await m.veiculo();
    for (const tipo of ['RECEITA', 'ESTORNO', 'APORTE_RESERVA']) {
      const res = await m.criar(
        m.base({
          tipo,
          ...(tipo === 'APORTE_RESERVA' ? { meioPagamentoId: null } : {}),
          ...(tipo === 'ESTORNO' ? {} : { categoriaId: null }),
          abastecimento: m.abast(v),
        }),
      );
      expect(res.status, tipo).toBe(422);
      expect((await json<Problema>(res)).code).toBe('ABASTECIMENTO_NAO_APLICAVEL');
    }
    expect(await m.linhas()).toBe(0);
  });

  test('CA-09: veículo de outro usuário responde 404, igual ao inexistente (RN-ISO-01..03)', async () => {
    const m = await montar();
    const b = await m.novoUsuario('Bruno Ledger');
    const alheio = (await json<{ id: number }>(await b.pedir('POST', '/veiculos', { nome: 'Alheio' }))).id;
    const res = await m.criar(m.base({ abastecimento: m.abast(alheio) }));
    expect(res.status).toBe(404);
    const inexistente = await m.criar(m.base({ abastecimento: m.abast(999999) }));
    expect(inexistente.status).toBe(404);
    const semId = async (r: Response) => {
      const { request_id: _, ...resto } = await json<Record<string, unknown>>(r);
      return resto;
    };
    expect(await semId(res)).toEqual(await semId(inexistente));
  });

  test('CA-09: PUT com veículo de outro usuário responde 404 e não altera o lançamento (RN-ISO-01..03)', async () => {
    const m = await montar();
    const v = await m.veiculo();
    const b = await m.novoUsuario('Bruno Ledger PUT');
    const alheio = (await json<{ id: number }>(await b.pedir('POST', '/veiculos', { nome: 'Alheio' }))).id;
    const l = await json<LancamentoDto>(await m.criar(m.base({ abastecimento: m.abast(v) })));
    const res = await m.pedir('PUT', `/lancamentos/${l.id}`, {
      valor: 20000,
      estabelecimento: l.estabelecimento,
      data: '2026-12-05',
      meioPagamentoId: m.contaPropria,
      responsavelId: m.titular,
      categoriaId: m.gasolina,
      abastecimento: m.abast(alheio),
    });
    expect(res.status).toBe(404);
  });

  test('PUT: ausente mantém, objeto altera, null remove (Q-2)', async () => {
    const m = await montar();
    const v = await m.veiculo();
    const l = await json<LancamentoDto>(await m.criar(m.base({ abastecimento: m.abast(v) })));
    const corpo = (extra: object) => ({
      valor: 20000,
      estabelecimento: l.estabelecimento,
      data: '2026-12-05',
      meioPagamentoId: m.contaPropria,
      responsavelId: m.titular,
      categoriaId: m.gasolina,
      ...extra,
    });
    const mantido = await json<LancamentoDto>(await m.pedir('PUT', `/lancamentos/${l.id}`, corpo({})));
    expect(mantido.abastecimento?.odometroKm).toBe(45000);

    const alterado = await json<LancamentoDto>(
      await m.pedir(
        'PUT',
        `/lancamentos/${l.id}`,
        corpo({ abastecimento: m.abast(v, { odometroKm: 45100 }) }),
      ),
    );
    expect(alterado.abastecimento?.odometroKm).toBe(45100);
    expect(await m.linhas()).toBe(1);

    const removido = await json<LancamentoDto>(
      await m.pedir('PUT', `/lancamentos/${l.id}`, corpo({ abastecimento: null })),
    );
    expect(removido.abastecimento).toBeNull();
    expect(await m.linhas()).toBe(0);
  });

  test('PUT: mudar a data de um abastecimento sem mandá-lo revalida o odômetro', async () => {
    const m = await montar();
    const v = await m.veiculo();
    await m.criar(m.base({ data: '2026-12-01', abastecimento: m.abast(v, { odometroKm: 45000 }) }));
    const l = await json<LancamentoDto>(
      await m.criar(m.base({ data: '2026-12-10', abastecimento: m.abast(v, { odometroKm: 45600 }) })),
    );
    const res = await m.pedir('PUT', `/lancamentos/${l.id}`, {
      valor: 20000,
      estabelecimento: l.estabelecimento,
      data: '2026-11-20', // antes do 45.000 de 01/12, com km 45.600: incoerente
      meioPagamentoId: m.contaPropria,
      responsavelId: m.titular,
      categoriaId: m.gasolina,
    });
    expect(res.status).toBe(422);
    expect((await json<Problema>(res)).code).toBe('ODOMETRO_INCOERENTE');
  });

  test('PUT: trocar para receita sem remover o abastecimento é 422', async () => {
    const m = await montar();
    const v = await m.veiculo();
    const l = await json<LancamentoDto>(await m.criar(m.base({ abastecimento: m.abast(v) })));
    const res = await m.pedir('PUT', `/lancamentos/${l.id}`, {
      tipo: 'RECEITA',
      valor: 20000,
      estabelecimento: l.estabelecimento,
      data: '2026-12-05',
      meioPagamentoId: m.contaPropria,
      responsavelId: m.titular,
    });
    expect(res.status).toBe(422);
    expect((await json<Problema>(res)).code).toBe('ABASTECIMENTO_NAO_APLICAVEL');
  });

  test('CA-10: excluir o lançamento apaga o abastecimento junto', async () => {
    const m = await montar();
    const v = await m.veiculo();
    const l = await json<LancamentoDto>(await m.criar(m.base({ abastecimento: m.abast(v) })));
    expect(await m.linhas()).toBe(1);
    expect((await m.pedir('DELETE', `/lancamentos/${l.id}`)).status).toBe(204);
    expect(await m.linhas()).toBe(0);
  });

  test('CA-10: em fatura fechada o abastecimento é imutável (remover ou alterar = 422 FATURA_FECHADA); reenviar igual passa', async () => {
    let fechada = false;
    const m = await montar({ fechada: () => fechada });
    const v = await m.veiculo();
    const l = await json<LancamentoDto>(await m.criar(m.base({ abastecimento: m.abast(v) })));
    fechada = true;
    const corpo = (extra: object) => ({
      valor: 20000,
      estabelecimento: l.estabelecimento,
      data: '2026-12-05',
      meioPagamentoId: m.contaPropria,
      responsavelId: m.titular,
      categoriaId: m.gasolina,
      ...extra,
    });
    const alterar = await m.pedir(
      'PUT',
      `/lancamentos/${l.id}`,
      corpo({ abastecimento: m.abast(v, { odometroKm: 45010 }) }),
    );
    expect(alterar.status).toBe(422);
    expect((await json<Problema>(alterar)).code).toBe('FATURA_FECHADA');
    const remover = await m.pedir('PUT', `/lancamentos/${l.id}`, corpo({ abastecimento: null }));
    expect(remover.status).toBe(422);
    const igual = await m.pedir('PUT', `/lancamentos/${l.id}`, corpo({ abastecimento: m.abast(v) }));
    expect(igual.status).toBe(200);
    expect(await m.linhas()).toBe(1);
  });

  test('CA-21: o mesmo reenvio com a mesma chave grava uma única vez; outro abastecimento com a mesma chave é conflito', async () => {
    const m = await montar();
    const v = await m.veiculo();
    const chave = crypto.randomUUID();
    const corpo = m.base({ abastecimento: m.abast(v) });
    const primeiro = await m.criar(corpo, chave);
    const segundo = await m.criar(corpo, chave);
    expect(primeiro.status).toBe(201);
    expect(segundo.status).toBe(201);
    expect(await m.linhas()).toBe(1);
    const outro = await m.criar({ ...corpo, abastecimento: m.abast(v, { odometroKm: 46000 }) }, chave);
    expect(outro.status).toBe(409);
  });
});
