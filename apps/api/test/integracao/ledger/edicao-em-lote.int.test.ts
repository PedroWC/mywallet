import { describe, expect, test } from 'bun:test';
import type { AReceberDto, ExtratoResponsavelDto, ResumoMesDto } from '@extrato/shared';
import { inserirLancamentoDireto } from '../../support/lancamentos';
import { montarLedger } from '../../support/ledger-http';
import { consultar } from '../../support/postgres';

const corpo = async <T>(res: Response) => (await res.json()) as T;
type Ledger = Awaited<ReturnType<typeof montarLedger>>;

const tres = (l: Ledger, extra: object = {}) =>
  Promise.all(
    [1000, 2000, 3000].map((valor) =>
      inserirLancamentoDireto(l.pool, l.u.id, {
        meioId: l.contaPropria,
        responsavelId: l.titular,
        valor,
        ...extra,
      }),
    ),
  );
const categoriasDe = async (l: Ledger, ids: number[]) =>
  (
    await consultar<{ C: number | null }>(
      l.pool,
      `SELECT categoria_id AS c FROM lancamento WHERE id IN (${ids.join(',')}) ORDER BY id`,
    )
  ).map((r) => r.C);

describe('Edição em lote (RF-LAN-11)', () => {
  test('categoria em 3 lançamentos: todos atualizados', async () => {
    const l = await montarLedger();
    const ids = await tres(l);
    const res = await l.pedir('PUT', '/lancamentos/lote', { ids, categoriaId: l.mercado });
    expect(res.status).toBe(200);
    expect(await corpo(res)).toEqual({ atualizados: 3 });
    expect(await categoriasDe(l, ids)).toEqual([l.mercado, l.mercado, l.mercado]);
  });

  test('responsável de um terceiro: o saldo a receber sobe a soma (RF-ARE-01)', async () => {
    const l = await montarLedger();
    const r = await l.pedir('POST', '/responsaveis', { nome: 'Mãe' });
    const mae = (await corpo<{ id: number }>(r)).id;
    const ids = await tres(l);
    expect((await l.pedir('PUT', '/lancamentos/lote', { ids, responsavelId: mae })).status).toBe(200);
    const ext = await corpo<ExtratoResponsavelDto>(await l.pedir('GET', `/a-receber/${mae}`));
    expect(ext.saldo).toBe(6000);
    const ar = await corpo<AReceberDto>(await l.pedir('GET', '/a-receber'));
    expect(ar.totalAReceber).toBe(6000);
  });

  test('conferido e fatura fechada: 200 e a conferência continua (RN-LAN-08/09 não citam categoria)', async () => {
    const l = await montarLedger({
      faturaFechada: () => ({
        emFaturaFechada: async () => true,
        emFaturaFechadaVarios: async (ids: number[]) => new Set(ids),
        travarEVerificar: async (ids: number[]) => new Set(ids),
      }),
    });
    const conferido = await inserirLancamentoDireto(l.pool, l.u.id, {
      meioId: l.contaPropria,
      responsavelId: l.titular,
      conferido: true,
    });
    const outro = await inserirLancamentoDireto(l.pool, l.u.id, {
      meioId: l.contaPropria,
      responsavelId: l.titular,
    });
    const res = await l.pedir('PUT', '/lancamentos/lote', {
      ids: [conferido, outro],
      categoriaId: l.mercado,
    });
    expect(res.status).toBe(200);
    const [linha] = await consultar<{ CONFERIDO: number }>(
      l.pool,
      'SELECT conferido FROM lancamento WHERE id = :id',
      {
        id: conferido,
      },
    );
    expect(linha?.CONFERIDO).toBe(1);
  });

  test('um id de outro usuário no meio: 404 e nenhum dos 3 muda (tudo ou nada)', async () => {
    const l = await montarLedger();
    const b = await l.novoUsuario('Bia Lote');
    const alheio = await inserirLancamentoDireto(l.pool, b.u.id, {
      meioId: b.contaPropria,
      responsavelId: b.titular,
    });
    const [x, y, z] = await tres(l);
    const ids = [x as number, alheio, y as number, z as number];
    const res = await l.pedir('PUT', '/lancamentos/lote', { ids, categoriaId: l.mercado });
    expect(res.status).toBe(404);
    expect((await corpo<{ code: string }>(res)).code).toBe('RECURSO_NAO_ENCONTRADO');
    expect(await categoriasDe(l, [x as number, y as number, z as number])).toEqual([null, null, null]);
    expect(await categoriasDe(l, [alheio])).toEqual([null]);
  });

  test('categoria inativa responde 422 CADASTRO_INATIVO e nada muda; responsável inativo também', async () => {
    const l = await montarLedger();
    const ids = await tres(l);
    expect((await l.pedir('POST', `/categorias/${l.restaurantes}/inativar`)).status).toBe(200);
    const res = await l.pedir('PUT', '/lancamentos/lote', { ids, categoriaId: l.restaurantes });
    expect(res.status).toBe(422);
    expect((await corpo<{ code: string }>(res)).code).toBe('CADASTRO_INATIVO');
    const r = await l.pedir('POST', '/responsaveis', { nome: 'Tio' });
    const tio = (await corpo<{ id: number }>(r)).id;
    await l.pedir('POST', `/responsaveis/${tio}/inativar`);
    const res2 = await l.pedir('PUT', '/lancamentos/lote', { ids, responsavelId: tio });
    expect(res2.status).toBe(422);
    expect(await categoriasDe(l, ids)).toEqual([null, null, null]);
  });

  test('categoria de outro usuário: 404', async () => {
    const l = await montarLedger();
    const b = await l.novoUsuario('Bia Cat');
    const ids = await tres(l);
    const res = await l.pedir('PUT', '/lancamentos/lote', { ids, categoriaId: b.mercado });
    expect(res.status).toBe(404);
  });

  test('ids repetidos, mais de 100 ids e corpo sem campo: 400 ENTRADA_INVALIDA', async () => {
    const l = await montarLedger();
    const [x] = await tres(l);
    for (const c of [
      { ids: [x, x], categoriaId: l.mercado },
      { ids: Array.from({ length: 101 }, (_, i) => i + 1), categoriaId: l.mercado },
      { ids: [x] },
    ]) {
      const res = await l.pedir('PUT', '/lancamentos/lote', c);
      expect(res.status).toBe(400);
      expect((await corpo<{ code: string }>(res)).code).toBe('ENTRADA_INVALIDA');
    }
  });

  test('PUT /lancamentos/lote não cai na rota /:id (404 de id malformado seria o sintoma)', async () => {
    const l = await montarLedger();
    const [x] = await tres(l);
    const res = await l.pedir('PUT', '/lancamentos/lote', { ids: [x], categoriaId: l.mercado });
    expect(res.status).toBe(200);
  });

  test('terceiro para o titular: o saldo a receber do terceiro cai a zero', async () => {
    const l = await montarLedger();
    const mae = (await corpo<{ id: number }>(await l.pedir('POST', '/responsaveis', { nome: 'Mãe' }))).id;
    const ids = await Promise.all(
      [1000, 2000].map((valor) =>
        inserirLancamentoDireto(l.pool, l.u.id, { meioId: l.contaPropria, responsavelId: mae, valor }),
      ),
    );
    expect((await corpo<ExtratoResponsavelDto>(await l.pedir('GET', `/a-receber/${mae}`))).saldo).toBe(3000);
    expect((await l.pedir('PUT', '/lancamentos/lote', { ids, responsavelId: l.titular })).status).toBe(200);
    expect((await corpo<ExtratoResponsavelDto>(await l.pedir('GET', `/a-receber/${mae}`))).saldo).toBe(0);
  });

  test('50/30/20 ligado: trocar a categoria move o consumo entre grupos no resumo do mês', async () => {
    const l = await montarLedger();
    const prefs = await corpo<Record<string, unknown>>(await l.pedir('GET', '/preferencias'));
    expect((await l.pedir('PUT', '/preferencias', { ...prefs, modoOrcamento: true })).status).toBe(200);
    const ids = await tres(l, { categoriaId: l.mercado });
    const consumo = async (g: string) => {
      const r = await corpo<ResumoMesDto>(await l.pedir('GET', '/mes/resumo?competencia=2026-12'));
      return r.orcamento?.grupos.find((x) => x.grupo === g)?.consumo;
    };
    expect(await consumo('NECESSIDADES')).toBe(6000);
    expect(await consumo('DESEJOS')).toBe(0);
    expect((await l.pedir('PUT', '/lancamentos/lote', { ids, categoriaId: l.restaurantes })).status).toBe(
      200,
    );
    expect(await consumo('NECESSIDADES')).toBe(0);
    expect(await consumo('DESEJOS')).toBe(6000);
  });
});
