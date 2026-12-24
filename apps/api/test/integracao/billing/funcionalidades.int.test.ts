import { describe, expect, test } from 'bun:test';
import type { Funcionalidades } from '../../../src/shared-kernel';
import { formularioDaFatura, pdfDeFatura } from '../../support/fatura';
import { pedirComo } from '../../support/isolamento';
import { montarLedger } from '../../support/ledger-http';
import { atribuirPlano } from '../../support/planos';

type Problema = { code: string; funcionalidade?: string };

/** Troca as funcionalidades do plano da pessoa, como o admin faria (ausente = liberada). */
async function montar(funcionalidades: Funcionalidades) {
  const l = await montarLedger();
  const planoId = await atribuirPlano(l.pool, l.u.id, {});
  const mudarPlano = (f: Funcionalidades) =>
    l.pool.query('UPDATE plano SET funcionalidades = $2::jsonb WHERE id = $1', [planoId, JSON.stringify(f)]);
  await mudarPlano(funcionalidades);
  const json = async <T>(r: Response | Promise<Response>) => (await (await r).json()) as T;
  const recusa = async (r: Response, funcionalidade: string) => {
    expect(r.status).toBe(422);
    expect(await json<Problema>(r)).toMatchObject({ code: 'FUNCIONALIDADE_NAO_INCLUIDA', funcionalidade });
  };
  return { l, mudarPlano, json, recusa };
}

describe('T2-O7 funcionalidades por plano (B4, RN-FUN-01 e 02)', () => {
  test('T2-O7 CA-F01: sem importacaoPdf a importação é recusada, nada é gravado e as antigas seguem visíveis', async () => {
    const m = await montar({});
    const importar = (bytes: Uint8Array) =>
      m.l.pedir('POST', '/faturas/importar', formularioDaFatura(bytes, { meioPagamentoId: m.l.credito }));
    expect((await importar(pdfDeFatura())).status).toBe(201);
    await m.mudarPlano({ importacaoPdf: false });
    // Nem lê o arquivo: um PDF quebrado recebe a mesma recusa.
    await m.recusa(await importar(new TextEncoder().encode('%PDF-1.4 quebrado')), 'importacaoPdf');
    const [n] = (
      await m.l.pool.query('SELECT count(*)::int AS n FROM fatura WHERE usuario_id = $1', [m.l.u.id])
    ).rows as { n: number }[];
    expect(n?.n).toBe(1);
    expect((await m.json<{ itens: unknown[] }>(m.l.pedir('GET', '/faturas'))).itens).toHaveLength(1);
  });

  test('T2-O7 CA-F01: sem relatorioAnual as duas consultas do ano são recusadas; liberada, respondem', async () => {
    const m = await montar({ relatorioAnual: false });
    const rotas = ['/relatorios/anual?ano=2026', '/relatorios/anual/categorias?ano=2026'];
    for (const rota of rotas) await m.recusa(await m.l.pedir('GET', rota), 'relatorioAnual');
    for (const liberada of [{ relatorioAnual: true }, {}]) {
      await m.mudarPlano(liberada);
      for (const rota of rotas) expect((await m.l.pedir('GET', rota)).status).toBe(200);
    }
  });

  test('T2-O7 CA-F03: sem modo503020 não há menção ao modo; com o plano de volta, a preferência vale', async () => {
    const m = await montar({});
    const prefs = () => m.json<Record<string, unknown>>(m.l.pedir('GET', '/preferencias'));
    const orcamento = async () =>
      (await m.json<{ orcamento: object | null }>(m.l.pedir('GET', '/mes/resumo?competencia=2026-12')))
        .orcamento;
    const iniciais = await prefs();
    const salva = await m.l.pedir('PUT', '/preferencias', { ...iniciais, modoOrcamento: true });
    expect(salva.status).toBe(200);
    expect(await orcamento()).not.toBeNull();

    await m.mudarPlano({ modo503020: false });
    expect((await prefs()).modoOrcamento).toBe(false);
    expect(await orcamento()).toBeNull();
    // Salvar outra preferência não apaga a escolha guardada, nem liga o modo.
    for (const modoOrcamento of [false, true]) {
      const r = await m.l.pedir('PUT', '/preferencias', { ...iniciais, toleranciaDias: 4, modoOrcamento });
      expect(await m.json<Record<string, unknown>>(r)).toMatchObject({
        modoOrcamento: false,
        toleranciaDias: 4,
      });
    }

    await m.mudarPlano({});
    expect(await prefs()).toMatchObject({ modoOrcamento: true, toleranciaDias: 4 });
    expect(await orcamento()).not.toBeNull();
  });

  test('T2-O7 CA-F02: sem tokenApi, criar e usar token é recusado; com o plano de volta, o mesmo token vale', async () => {
    const m = await montar({});
    const criar = () =>
      m.l.pedir('POST', '/tokens-api', {
        nome: 'Agente',
        validadeDias: 30,
        escopos: ['lancamentos:criar', 'cadastros:ler'],
      });
    const t = await m.json<{ id: number; token: string }>(criar());
    const usar = (token = t.token) =>
      pedirComo(m.l.app, token, { metodo: 'GET', caminho: '/agente/cadastros' });
    const usos = async () =>
      (await m.l.pool.query('SELECT ultimo_uso_em FROM token_api WHERE id = $1', [t.id])).rows[0];

    await m.mudarPlano({ tokenApi: false });
    await m.recusa(await criar(), 'tokenApi');
    const negado = await usar();
    expect(negado.status).toBe(403);
    expect(await m.json<Problema>(negado)).toMatchObject({ code: 'FUNCIONALIDADE_NAO_INCLUIDA' });
    expect(await usos()).toMatchObject({ ultimo_uso_em: null });
    // Quem não tem credencial válida não descobre nada do plano.
    expect((await usar('ext_token-que-nao-existe-123456')).status).toBe(401);
    // O token não foi revogado e continua na lista, de onde pode ser revogado.
    const { itens } = await m.json<{ itens: { status: string }[] }>(m.l.pedir('GET', '/tokens-api'));
    expect(itens.map((i) => i.status)).toEqual(['ATIVO']);

    await m.mudarPlano({});
    expect((await usar()).status).toBe(200);
    await m.mudarPlano({ tokenApi: false });
    expect((await m.l.pedir('DELETE', `/tokens-api/${t.id}`)).status).toBe(204);
  });
});
