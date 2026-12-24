import { describe, expect, test } from 'bun:test';
import { type ExportacaoDadosDto, type TetoCategoriaDto, VALOR_MAXIMO_CENTAVOS } from '@extrato/shared';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { RepositorioTetosPostgres } from '../../../src/modules/budget/infra/teto-repositorio-postgres';
import { Competencia, ok } from '../../../src/shared-kernel';
import { montarLedger } from '../../support/ledger-http';
import { emitirAccessToken, SENHA_PADRAO_TESTE } from '../../support/usuarios';

type Ledger = Awaited<ReturnType<typeof montarLedger>>;

const corpo = async <T>(res: Response) => (await res.json()) as T;
const competencia = (texto: string) => {
  const c = Competencia.parse(texto);
  if (!c.ok) throw c.erro;
  return c.valor;
};

const montar = () => montarLedger({ comCredito: false });

async function definir(l: Pick<Ledger, 'pedir'>, categoriaId: number, valor: number | null) {
  const res = await l.pedir('PUT', `/tetos/${categoriaId}`, { valor });
  expect(res.status).toBe(200);
  return corpo<TetoCategoriaDto>(res);
}

const listar = async (l: Pick<Ledger, 'pedir'>) =>
  (await corpo<{ itens: TetoCategoriaDto[] }>(await l.pedir('GET', '/tetos'))).itens;

const linhas = (l: Ledger, categoriaId: number) =>
  l.contar('SELECT COUNT(*) AS n FROM meta_categoria WHERE categoria_id = :c', { c: categoriaId });

/** Teto vigente em cada mês, lido pelo repositório (o resumo do mês usa a mesma leitura). */
async function linhaDoTempo(l: Ledger, meses: string[]) {
  const r = await new UnitOfWorkPostgres(l.pool).executar(async (cx) => {
    const repo = new RepositorioTetosPostgres(cx, l.u.id);
    const valores: (number | null)[] = [];
    for (const m of meses) {
      const vigente = (await repo.vigentesEm(competencia(m))).find((t) => t.categoriaId === l.mercado);
      valores.push(vigente?.valor ?? null);
    }
    return ok(valores);
  });
  if (!r.ok) throw r.erro;
  return r.valor;
}

describe('tetos por categoria (RN-TET-02, RN-TET-03)', () => {
  test('TETO CA-02: vale da definição até a próxima; mudar ou remover não altera os meses passados', async () => {
    const l = await montar();
    // O relógio anda meses: cada passo precisa de um token emitido naquele instante.
    const em = async (instante: string, valor: number | null) => {
      l.relogio.definir(instante);
      const token = await emitirAccessToken(l.u, l.relogio);
      const res = await l.app.request(`/api/v1/tetos/${l.mercado}`, {
        method: 'PUT',
        headers: {
          'X-Real-IP': '198.51.100.88',
          Authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ valor }),
      });
      expect(res.status).toBe(200);
      return corpo<TetoCategoriaDto>(res);
    };
    expect(await em('2027-03-10T15:00:00Z', 80000)).toEqual({
      categoriaId: l.mercado,
      nome: 'Mercado',
      valor: 80000,
      desde: '2027-03',
    });
    expect(await linhaDoTempo(l, ['2027-02', '2027-03', '2027-04'])).toEqual([null, 80000, 80000]);
    await em('2027-05-10T15:00:00Z', 90000);
    expect(await linhaDoTempo(l, ['2027-03', '2027-04', '2027-05', '2027-06'])).toEqual([
      80000, 80000, 90000, 90000,
    ]);
    expect(await em('2027-06-10T15:00:00Z', null)).toMatchObject({ valor: null, desde: null });
    expect(await linhaDoTempo(l, ['2027-02', '2027-04', '2027-05', '2027-06', '2027-07'])).toEqual([
      null,
      80000,
      90000,
      null,
      null,
    ]);
  });

  test('RN-TET-03: às 22h30 de 31/01 em Campo Grande (já fevereiro em UTC) grava janeiro', async () => {
    const base = await montar();
    base.relogio.definir('2027-02-01T02:30:00Z');
    const l = { ...base, ...(await base.novoUsuario('Bia Fuso')) };
    expect((await definir(l, l.mercado, 50000)).desde).toBe('2027-01');
  });

  test('RN-TET-03: redefinir no mesmo mês, até ao mesmo tempo, deixa uma linha só e vale uma das duas', async () => {
    const l = await montar();
    await definir(l, l.mercado, 10000);
    await definir(l, l.mercado, 20000);
    expect((await listar(l)).find((t) => t.categoriaId === l.mercado)?.valor).toBe(20000);
    const [a, b] = await Promise.all([
      l.pedir('PUT', `/tetos/${l.mercado}`, { valor: 30000 }),
      l.pedir('PUT', `/tetos/${l.mercado}`, { valor: 40000 }),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    expect(await linhas(l, l.mercado)).toBe(1);
    expect([30000, 40000]).toContain(
      (await listar(l)).find((t) => t.categoriaId === l.mercado)?.valor as number,
    );
  });

  test('GET /tetos traz todas as categorias ativas, com teto ou sem; funciona com o recurso desligado, sem ligá-lo', async () => {
    const l = await montar();
    await definir(l, l.mercado, 80000);
    expect((await l.pedir('POST', `/categorias/${l.restaurantes}/inativar`)).status).toBe(200);
    const itens = await listar(l);
    expect(itens.find((t) => t.categoriaId === l.mercado)).toEqual({
      categoriaId: l.mercado,
      nome: 'Mercado',
      valor: 80000,
      desde: '2026-12',
    });
    expect(itens.some((t) => t.categoriaId === l.restaurantes)).toBe(false);
    const ativas = await corpo<{ itens: { id: number }[] }>(await l.pedir('GET', '/categorias'));
    expect(itens.map((t) => t.categoriaId)).toEqual(ativas.itens.map((c) => c.id));
    expect(itens.filter((t) => t.valor === null).every((t) => t.desde === null)).toBe(true);
    const prefs = await corpo<{ tetoPorCategoria: boolean }>(await l.pedir('GET', '/preferencias'));
    expect(prefs.tetoPorCategoria).toBe(false);
  });

  test('TETO CA-05: categoria de outra pessoa ou inexistente responde 404, nada é gravado e cada um só vê os próprios tetos', async () => {
    const l = await montar();
    const outra = await l.novoUsuario('Outra Pessoa');
    await definir(l, l.mercado, 80000);
    for (const id of [l.mercado, 999_999_999, 'abc']) {
      const res = await outra.pedir('PUT', `/tetos/${id}`, { valor: 100 });
      expect(res.status).toBe(404);
      expect((await corpo<{ code: string }>(res)).code).toBe('RECURSO_NAO_ENCONTRADO');
    }
    expect(
      await l.contar('SELECT COUNT(*) AS n FROM meta_categoria WHERE usuario_id = :u', { u: outra.u.id }),
    ).toBe(0);
    expect((await listar(outra)).every((t) => t.valor === null)).toBe(true);
    expect((await listar(l)).find((t) => t.categoriaId === l.mercado)?.valor).toBe(80000);
  });

  test('TETO CA-06: valor zero, negativo, quebrado, acima do máximo ou ausente é recusado com a mensagem do campo', async () => {
    const l = await montar();
    for (const valor of [0, -1, 10.5, VALOR_MAXIMO_CENTAVOS + 1, '800', undefined]) {
      const res = await l.pedir('PUT', `/tetos/${l.mercado}`, { valor });
      expect(res.status, String(valor)).toBe(400);
      const p = await corpo<{ code: string; erros: { campo: string; mensagem: string }[] }>(res);
      expect(p.code).toBe('ENTRADA_INVALIDA');
      expect(p.erros[0]?.campo).toBe('valor');
      expect(p.erros[0]?.mensagem).not.toBe('');
    }
    expect(await linhas(l, l.mercado)).toBe(0);
    expect((await definir(l, l.mercado, 1)).valor).toBe(1);
    expect((await definir(l, l.mercado, VALOR_MAXIMO_CENTAVOS)).valor).toBe(VALOR_MAXIMO_CENTAVOS);
  });

  test('TETO CA-07: ter teto não impede excluir a categoria sem uso, e os tetos dela somem', async () => {
    const l = await montar();
    await definir(l, l.mercado, 80000);
    expect(await linhas(l, l.mercado)).toBe(1);
    expect((await l.pedir('DELETE', `/categorias/${l.mercado}`)).status).toBe(204);
    expect(await linhas(l, l.mercado)).toBe(0);
  });

  test('TETO CA-10: a exportação traz os tetos e a escolha; excluir a conta apaga', async () => {
    const l = await montar();
    const outra = await l.novoUsuario('Outra Pessoa');
    await definir(l, l.mercado, 80000);
    await definir(l, l.restaurantes, null);
    const exportar = async (p: Ledger['pedir']) =>
      (await corpo<ExportacaoDadosDto>(await p('GET', '/eu/exportacao'))).dados;
    const meus = await exportar(l.pedir);
    expect(meus.tetosCategoria).toEqual([
      expect.objectContaining({ categoriaId: l.mercado, competencia: '2026-12', valor: 80000 }),
      expect.objectContaining({ categoriaId: l.restaurantes, competencia: '2026-12', valor: null }),
    ]);
    expect(meus.preferencias[0]).toMatchObject({ tetoPorCategoria: false });
    expect((await exportar(outra.pedir)).tetosCategoria).toEqual([]);

    const excluir = await l.pedir('POST', '/auth/conta/excluir', { senha: SENHA_PADRAO_TESTE });
    expect(excluir.status).toBe(204);
    expect(
      await l.contar('SELECT COUNT(*) AS n FROM meta_categoria WHERE usuario_id = :u', { u: l.u.id }),
    ).toBe(0);
  });
});
