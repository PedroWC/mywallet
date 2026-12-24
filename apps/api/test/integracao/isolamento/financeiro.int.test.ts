import { describe, expect, test } from 'bun:test';
import { formularioDaFatura, pdfDeFatura } from '../../support/fatura';
import { formularioDaPlanilha, planilhaDaFixture } from '../../support/importacao';
import {
  corpoDoProblema,
  esperarNaoEncontradoIndistinguivel,
  pedirComo,
  RECURSOS_FINANCEIROS,
  type RequisicaoDeTeste,
  type UsuarioComToken,
  usuariosComOnboarding,
} from '../../support/isolamento';
import { obterBancoDeTeste } from '../../support/postgres';
import { criarAppDeTeste, errosDoApp, marcaDeErros } from '../../support/usuarios';

type Item = { id: number };
const json = async <T>(r: Response) => (await r.json()) as T;

async function montar() {
  const { pool } = await obterBancoDeTeste();
  const app = await criarAppDeTeste();
  return { app, ...(await usuariosComOnboarding(app, pool)) };
}

const ids = (itens: Item[]) => itens.map((i) => i.id);
const listar = async (
  app: Awaited<ReturnType<typeof criarAppDeTeste>>,
  u: UsuarioComToken,
  caminho: string,
) => json<{ itens: Item[] }>(await pedirComo(app, u.token, { metodo: 'GET', caminho }));

function lancamento(u: UsuarioComToken, extra: object = {}): RequisicaoDeTeste {
  return {
    metodo: 'POST',
    caminho: '/lancamentos',
    corpo: {
      valor: 100,
      estabelecimento: 'Isolamento Próprio',
      meioPagamentoId: u.meio,
      responsavelId: u.titular,
      ...extra,
    },
  };
}

describe('isolamento financeiro entre usuários (RNF-05, RN-ISO-01..03, RN-USR-08)', () => {
  for (const recurso of RECURSOS_FINANCEIROS) {
    test(`${recurso.nome}: B e ADMIN C recebem 404 indistinguível e nada muda em A`, async () => {
      const { app, a, b, adminC } = await montar();
      const id = await recurso.criar(app, a.token);
      const antes = await json(await pedirComo(app, a.token, recurso.ler(id)));
      for (const intruso of [b, adminC]) {
        await esperarNaoEncontradoIndistinguivel(app, intruso.token, (x) => recurso.rotas(x, intruso), id);
      }
      expect(await json(await pedirComo(app, a.token, recurso.ler(id)))).toEqual(antes);
    });
  }

  for (const papel of ['SUPORTE', 'FINANCEIRO'] as const) {
    test(`T2-O8 CA-P06: ${papel} recebe 404 em todo recurso financeiro de outra pessoa (D-04)`, async () => {
      const { pool } = await obterBancoDeTeste();
      const { app, a, b } = await montar();
      await pool.query('UPDATE usuario SET papel = $1 WHERE id = $2', [papel, b.usuario.id]);
      for (const recurso of RECURSOS_FINANCEIROS) {
        const id = await recurso.criar(app, a.token);
        await esperarNaoEncontradoIndistinguivel(app, b.token, (x) => recurso.rotas(x, b), id);
      }
    });
  }

  for (const [nome, caminho] of [
    ['meio de pagamento', '/meios-pagamento?incluirInativos=true'],
    ['responsável', '/responsaveis?incluirInativos=true'],
    ['categoria', '/categorias?incluirInativos=true'],
    ['veículo', '/veiculos?incluirInativos=true'],
  ] as const) {
    test(`lista de ${nome}: B e ADMIN C não veem o item de A (A vê)`, async () => {
      const { app, a, b, adminC } = await montar();
      const recurso = RECURSOS_FINANCEIROS.find(
        (r) => r.nome === nome,
      ) as (typeof RECURSOS_FINANCEIROS)[number];
      const idA = await recurso.criar(app, a.token);
      expect(ids((await listar(app, a, caminho)).itens)).toContain(idA);
      for (const u of [b, adminC]) expect(ids((await listar(app, u, caminho)).itens)).not.toContain(idA);
    });
  }

  test('lançamentos, sugestões e padrões: cada um vê só o seu (com controle positivo)', async () => {
    const { app, a, b, adminC } = await montar();
    const criar = async (u: UsuarioComToken, estabelecimento: string) =>
      json<{ id: number }>(await pedirComo(app, u.token, lancamento(u, { estabelecimento })));
    const deA = await criar(a, 'Isolamento Alfa');
    const deB = await criar(b, 'Isolamento Beta');

    const sugestoes = async (u: UsuarioComToken) =>
      (
        await json<{ itens: { estabelecimento: string }[] }>(
          await pedirComo(app, u.token, { metodo: 'GET', caminho: '/lancamentos/sugestoes?prefixo=isol' }),
        )
      ).itens.map((i) => i.estabelecimento);
    expect(await sugestoes(a)).toEqual(['Isolamento Alfa']);
    expect(await sugestoes(b)).toEqual(['Isolamento Beta']);
    expect(await sugestoes(adminC)).toEqual([]);

    expect(ids((await listar(app, a, '/lancamentos')).itens)).toEqual([deA.id]);
    expect(ids((await listar(app, b, '/lancamentos')).itens)).toEqual([deB.id]);
    expect((await listar(app, adminC, '/lancamentos')).itens).toEqual([]);

    for (const u of [a, b, adminC]) {
      const p = await json<{ responsavelId: number }>(
        await pedirComo(app, u.token, { metodo: 'GET', caminho: '/lancamentos/padroes' }),
      );
      expect(p.responsavelId).toBe(u.titular);
    }
  });

  test('CSV do mês (RF-REL-02): B e ADMIN C recebem só o cabeçalho; o de A tem a linha', async () => {
    const { app, a, b, adminC } = await montar();
    await pedirComo(
      app,
      a.token,
      lancamento(a, { estabelecimento: 'Csv Exclusivo de A', data: '2026-12-05' }),
    );
    const csv = async (u: UsuarioComToken) => {
      const r = await pedirComo(app, u.token, {
        metodo: 'GET',
        caminho: '/lancamentos/exportar?competencia=2026-12',
      });
      expect(r.status).toBe(200);
      return r.text();
    };
    expect(await csv(a)).toContain('Csv Exclusivo de A');
    for (const u of [b, adminC]) {
      const texto = await csv(u);
      expect(texto).not.toContain('Csv Exclusivo de A');
      expect(texto.trimEnd().split('\r\n')).toHaveLength(1);
    }
  });

  test('RN-ISO-02: B e ADMIN C não referenciam meio, responsável ou categoria de A', async () => {
    const { app, a, b, adminC } = await montar();
    const alheios: Record<string, number> = {};
    for (const r of RECURSOS_FINANCEIROS) alheios[r.nome] = await r.criar(app, a.token);
    const inexistente = 999_999_999;

    for (const u of [b, adminC]) {
      const proprio = await json<{ id: number }>(await pedirComo(app, u.token, lancamento(u)));
      const cenarios = [
        ['meioPagamentoId', alheios['meio de pagamento']],
        ['responsavelId', alheios.responsável],
        ['categoriaId', alheios.categoria],
      ] as const;
      for (const [metodo, caminho] of [
        ['POST', '/lancamentos'],
        ['PUT', `/lancamentos/${proprio.id}`],
      ] as const) {
        for (const [campo, idAlheio] of cenarios) {
          const req = (v: number): RequisicaoDeTeste => ({
            metodo,
            caminho,
            corpo: {
              valor: 100,
              estabelecimento: 'X',
              data: '2026-12-01',
              meioPagamentoId: u.meio,
              responsavelId: u.titular,
              [campo]: v,
            },
          });
          const rotulo = `${metodo} ${campo}`;
          const alheio = await pedirComo(app, u.token, req(idAlheio as number));
          const nada = await pedirComo(app, u.token, req(inexistente));
          expect(alheio.status, rotulo).toBe(404);
          const corpoAlheio = await corpoDoProblema(alheio);
          expect(corpoAlheio.code, rotulo).toBe('RECURSO_NAO_ENCONTRADO');
          expect(corpoAlheio, rotulo).toEqual(await corpoDoProblema(nada));
        }
      }
      const { itens } = await listar(app, u, '/lancamentos');
      expect(ids(itens)).toEqual([proprio.id]);
      expect((itens[0] as unknown as { estabelecimento: string }).estabelecimento).toBe('Isolamento Próprio');
    }
  });

  test('edição em lote (RF-LAN-11): B e ADMIN C com lançamentos de A recebem 404 e nada muda em A', async () => {
    const { app, a, b, adminC } = await montar();
    const idA = await json<{ id: number }>(await pedirComo(app, a.token, lancamento(a)));
    for (const u of [b, adminC]) {
      const proprio = await json<{ id: number }>(await pedirComo(app, u.token, lancamento(u)));
      // Referências próprias do intruso, mas um lançamento de A no meio do lote.
      const req = (id: number): RequisicaoDeTeste => ({
        metodo: 'PUT',
        caminho: '/lancamentos/lote',
        corpo: { ids: [proprio.id, id], categoriaId: u.categoria, responsavelId: u.titular },
      });
      await esperarNaoEncontradoIndistinguivel(app, u.token, (x) => [req(x)], idA.id);
      const lido = await json<{ responsavel: { id: number }; categoria: unknown }>(
        await pedirComo(app, a.token, { metodo: 'GET', caminho: `/lancamentos/${idA.id}` }),
      );
      expect(lido.responsavel.id).toBe(a.titular);
      expect(lido.categoria).toBeNull();
      const meu = await json<{ categoria: unknown }>(
        await pedirComo(app, u.token, { metodo: 'GET', caminho: `/lancamentos/${proprio.id}` }),
      );
      expect(meu.categoria).toBeNull();
    }
  });

  test('edição em lote (RN-ISO-02): ids próprios com categoria ou responsável de A → 404 indistinguível e nada muda', async () => {
    const { app, a, b, adminC } = await montar();
    const catA = await json<Item>(
      await pedirComo(app, a.token, {
        metodo: 'POST',
        caminho: '/categorias',
        corpo: { nome: 'Cat Lote A' },
      }),
    );
    const respA = await json<Item>(
      await pedirComo(app, a.token, {
        metodo: 'POST',
        caminho: '/responsaveis',
        corpo: { nome: 'Resp Lote A' },
      }),
    );
    for (const u of [b, adminC]) {
      const proprio = await json<Item>(await pedirComo(app, u.token, lancamento(u)));
      const lote = (corpo: object): RequisicaoDeTeste => ({
        metodo: 'PUT',
        caminho: '/lancamentos/lote',
        corpo: { ids: [proprio.id], ...corpo },
      });
      await esperarNaoEncontradoIndistinguivel(app, u.token, (x) => [lote({ categoriaId: x })], catA.id);
      await esperarNaoEncontradoIndistinguivel(app, u.token, (x) => [lote({ responsavelId: x })], respA.id);
      const meu = await json<{ categoria: unknown; responsavel: { id: number } }>(
        await pedirComo(app, u.token, { metodo: 'GET', caminho: `/lancamentos/${proprio.id}` }),
      );
      expect(meu.categoria).toBeNull();
      expect(meu.responsavel.id).toBe(u.titular);
    }
  });

  test('CSV do mês (RF-REL-02): competência inválida → 400 problem+json, sem linha de dados', async () => {
    const { app, a } = await montar();
    await pedirComo(
      app,
      a.token,
      lancamento(a, { estabelecimento: 'Csv Invalido de A', data: '2026-12-05' }),
    );
    for (const q of ['?competencia=2026-13', '?competencia=abc', '?competencia=2026-1', '']) {
      const r = await pedirComo(app, a.token, { metodo: 'GET', caminho: `/lancamentos/exportar${q}` });
      expect(r.status, q).toBe(400);
      expect(r.headers.get('content-type'), q).toStartWith('application/problem+json');
      expect(r.headers.get('content-disposition'), q).toBeNull();
      const texto = await r.text();
      expect(texto, q).not.toContain('Csv Invalido de A');
      expect(texto, q).not.toContain('Estabelecimento');
      expect((JSON.parse(texto) as { code: string }).code, q).toBe('ENTRADA_INVALIDA');
    }
  });

  test('fixos: listas e prévia de B e ADMIN C não contêm os de A; geração de B não usa fixos de A', async () => {
    const { app, a, b, adminC } = await montar();
    const recurso = RECURSOS_FINANCEIROS.find(
      (r) => r.nome === 'recorrência',
    ) as (typeof RECURSOS_FINANCEIROS)[number];
    const idA = await recurso.criar(app, a.token);
    const lerPrevia = '/recorrencias/geracao?competencia=2026-12';
    expect(ids((await listar(app, a, '/recorrencias')).itens)).toContain(idA);
    const previaA = await json<{ itens: { recorrenciaId: number; descricao: string }[] }>(
      await pedirComo(app, a.token, { metodo: 'GET', caminho: lerPrevia }),
    );
    expect(previaA.itens.map((i) => i.recorrenciaId)).toContain(idA);
    for (const u of [b, adminC]) {
      expect(ids((await listar(app, u, '/recorrencias')).itens)).not.toContain(idA);
      const previa = await json<{ itens: { recorrenciaId: number }[] }>(
        await pedirComo(app, u.token, { metodo: 'GET', caminho: lerPrevia }),
      );
      expect(previa.itens).toEqual([]);
      const r = await pedirComo(app, u.token, {
        metodo: 'POST',
        caminho: '/recorrencias/geracao',
        corpo: { competencia: '2026-12' },
      });
      expect(r.status).toBe(200);
      expect(await json(r)).toEqual({ competencia: '2026-12', criados: 0, jaExistentes: 0 });
      expect((await listar(app, u, '/lancamentos?competencia=2026-12')).itens).toEqual([]);
    }
    expect((await listar(app, a, '/lancamentos?competencia=2026-12')).itens).toEqual([]);
  });

  test('parcelamentos: listas e a-vencer de B e ADMIN C vazias; B não usa categoria de A', async () => {
    const { app, a, b, adminC } = await montar();
    const recurso = RECURSOS_FINANCEIROS.find(
      (r) => r.nome === 'parcelamento',
    ) as (typeof RECURSOS_FINANCEIROS)[number];
    const idA = await recurso.criar(app, a.token);
    expect(ids((await listar(app, a, '/parcelamentos')).itens)).toContain(idA);
    const aVencerA = await json<{ itens: unknown[] }>(
      await pedirComo(app, a.token, { metodo: 'GET', caminho: '/parcelamentos/a-vencer' }),
    );
    expect(aVencerA.itens.length).toBeGreaterThan(0);
    for (const u of [b, adminC]) {
      expect((await listar(app, u, '/parcelamentos')).itens).toEqual([]);
      expect((await listar(app, u, '/parcelamentos/a-vencer')).itens).toEqual([]);
    }
    const corpoCom = (u: UsuarioComToken, categoriaId: number) => ({
      estabelecimento: 'X',
      valorParcela: 100,
      totalParcelas: 2,
      dataCompra: '2026-12-01',
      meioPagamentoId: u.meio,
      responsavelId: u.titular,
      categoriaId,
    });
    for (const u of [b, adminC]) {
      for (const caminho of ['/parcelamentos', '/parcelamentos/previa']) {
        const alheio = await pedirComo(app, u.token, {
          metodo: 'POST',
          caminho,
          corpo: corpoCom(u, a.categoria),
        });
        const nada = await pedirComo(app, u.token, {
          metodo: 'POST',
          caminho,
          corpo: corpoCom(u, 999_999_999),
        });
        expect(alheio.status, caminho).toBe(404);
        expect(await corpoDoProblema(alheio), caminho).toEqual(await corpoDoProblema(nada));
      }
      expect((await listar(app, u, '/parcelamentos')).itens).toEqual([]);
    }
  });

  test('GET /mes/resumo: B e ADMIN C recebem o resumo vazio do próprio usuário, nada de A (RN-ISO-01)', async () => {
    const { app, a, b, adminC } = await montar();
    await pedirComo(app, a.token, lancamento(a, { data: '2026-12-05', competencia: '2026-12' }));
    await pedirComo(
      app,
      a.token,
      lancamento(a, {
        tipo: 'RECEITA',
        estabelecimento: 'Salário Isolamento',
        data: '2026-12-05',
        competencia: '2026-12',
      }),
    );
    const fixo = RECURSOS_FINANCEIROS.find(
      (r) => r.nome === 'recorrência',
    ) as (typeof RECURSOS_FINANCEIROS)[number];
    await fixo.criar(app, a.token);
    const ler = { metodo: 'GET' as const, caminho: '/mes/resumo?competencia=2026-12' };
    const deA = await json<Record<string, unknown>>(await pedirComo(app, a.token, ler));
    expect(deA).toMatchObject({ receitas: 100, despesas: 100, fixosPendentes: 1, pendentesClassificacao: 1 });
    for (const u of [b, adminC]) {
      const r = await pedirComo(app, u.token, ler);
      expect(r.status).toBe(200);
      expect(await json(r)).toMatchObject({
        receitas: 0,
        despesas: 0,
        fixos: 0,
        variaveis: 0,
        aportes: 0,
        saldo: 0,
        porMeio: [],
        porResponsavel: [],
        porCategoria: [],
        aReceber: 0,
        fixosPendentes: 0,
        pendentesClassificacao: 0,
      });
    }
  });

  test('reserva (HU-24): B e ADMIN C veem reserva vazia e a meta de B não altera a de A (RN-ISO-01)', async () => {
    const { app, a, b, adminC } = await montar();
    await pedirComo(
      app,
      a.token,
      lancamento(a, {
        tipo: 'APORTE_RESERVA',
        valor: 7000,
        data: '2026-01-05',
        competencia: '2026-01',
        meioPagamentoId: null,
      }),
    );
    const meta = (valor: number): RequisicaoDeTeste => ({
      metodo: 'PUT',
      caminho: '/reserva/meta',
      corpo: { tipo: 'VALOR', valor },
    });
    expect((await pedirComo(app, a.token, meta(50000))).status).toBe(200);
    const ler = { metodo: 'GET' as const, caminho: '/reserva' };
    const deA = await json<{ saldo: number; metaVigente: { valor: number } | null }>(
      await pedirComo(app, a.token, ler),
    );
    expect(deA.saldo).toBe(7000);
    expect(deA.metaVigente?.valor).toBe(50000);
    for (const u of [b, adminC]) {
      const r = await json<{
        saldo: number;
        metaVigente: unknown;
        evolucao: { aportes: number; retiradas: number; saldoAcumulado: number; meta: number | null }[];
      }>(await pedirComo(app, u.token, ler));
      expect(r.saldo).toBe(0);
      expect(r.metaVigente).toBeNull();
      expect(r.evolucao).toHaveLength(12);
      for (const m of r.evolucao)
        expect(m).toMatchObject({ aportes: 0, retiradas: 0, saldoAcumulado: 0, meta: null });
    }
    expect((await pedirComo(app, b.token, meta(99900))).status).toBe(200);
    const depois = await json<{ saldo: number; metaVigente: { valor: number } | null }>(
      await pedirComo(app, a.token, ler),
    );
    expect(depois).toMatchObject({ saldo: 7000, metaVigente: { valor: 50000 } });
  });

  test('T2-O2 CA-04/CA-11/CA-16: categorias do ano, projeção e sugestões de A não aparecem para B nem para o ADMIN C', async () => {
    const { app, a, b, adminC } = await montar();
    await pedirComo(
      app,
      a.token,
      lancamento(a, { data: '2026-03-05', competencia: '2026-03', valor: 12345 }),
    );
    const deA = await json<{ totaisPorMes: number[] }>(
      await pedirComo(app, a.token, { metodo: 'GET', caminho: '/relatorios/anual/categorias?ano=2026' }),
    );
    expect(deA.totaisPorMes[2]).toBe(12345);
    for (const u of [b, adminC]) {
      const cat = await json<{ totaisPorMes: number[]; categorias: unknown[] }>(
        await pedirComo(app, u.token, { metodo: 'GET', caminho: '/relatorios/anual/categorias?ano=2026' }),
      );
      expect(cat.totaisPorMes.every((v) => v === 0)).toBe(true);
      expect(cat.categorias).toEqual([]);
      const proj = await json<{ meses: { comprometido: number; fixosReceita: number }[] }>(
        await pedirComo(app, u.token, { metodo: 'GET', caminho: '/projecao' }),
      );
      expect(proj.meses.every((m) => m.comprometido === 0 && m.fixosReceita === 0)).toBe(true);
      expect(
        await json(await pedirComo(app, u.token, { metodo: 'GET', caminho: '/recorrencias/sugestoes' })),
      ).toEqual({ sugestoes: [], aumentos: [] });
    }
  });

  test('relatório anual (HU-26): B e ADMIN C veem todos os meses zerados; o de A não (RN-ISO-01)', async () => {
    const { app, a, b, adminC } = await montar();
    await pedirComo(
      app,
      a.token,
      lancamento(a, {
        tipo: 'RECEITA',
        estabelecimento: 'Salário Anual',
        data: '2026-03-05',
        competencia: '2026-03',
      }),
    );
    await pedirComo(app, a.token, lancamento(a, { data: '2026-04-05', competencia: '2026-04' }));
    await pedirComo(
      app,
      a.token,
      lancamento(a, {
        tipo: 'APORTE_RESERVA',
        valor: 7000,
        data: '2026-05-05',
        competencia: '2026-05',
        meioPagamentoId: null,
      }),
    );
    type Anual = { meses: Record<string, number | null>[]; totais: Record<string, number | null> };
    const ler = { metodo: 'GET' as const, caminho: '/relatorios/anual?ano=2026' };
    const deA = await json<Anual>(await pedirComo(app, a.token, ler));
    expect(deA.totais.receitas).toBe(100);
    expect(deA.totais.despesas).toBe(100);
    expect(deA.totais.aportes).toBe(7000);
    for (const u of [b, adminC]) {
      const r = await pedirComo(app, u.token, ler);
      expect(r.status).toBe(200);
      const d = await json<Anual>(r);
      expect(d.meses).toHaveLength(12);
      for (const m of d.meses) {
        expect(m).toMatchObject({ receitas: 0, despesas: 0, aportes: 0, retiradasReserva: 0, saldo: 0 });
      }
      expect(d.totais).toMatchObject({ receitas: 0, despesas: 0, aportes: 0, saldo: 0 });
    }
  });

  test('exportação (HU-27 #1): a de B e a de ADMIN C não contêm id nem estabelecimento de A; a de A contém', async () => {
    const { app, a, b, adminC } = await montar();
    const bytesPlanilha = await planilhaDaFixture();
    const estabelecimento = `Exportacao Alfa ${crypto.randomUUID().slice(0, 8)}`;
    const lancamentoA = (await json<Item>(await pedirComo(app, a.token, lancamento(a, { estabelecimento }))))
      .id;
    const idsA: Record<string, number> = { lancamentos: lancamentoA };
    for (const [secao, nome] of [
      ['meiosPagamento', 'meio de pagamento'],
      ['responsaveis', 'responsável'],
      ['categorias', 'categoria'],
      ['veiculos', 'veículo'],
      ['parcelamentos', 'parcelamento'],
      ['recorrencias', 'recorrência'],
      ['faturas', 'fatura'],
      ['acertos', 'acerto'],
    ] as const) {
      const r = RECURSOS_FINANCEIROS.find((x) => x.nome === nome) as (typeof RECURSOS_FINANCEIROS)[number];
      idsA[secao] = await r.criar(app, a.token);
    }
    const importacao = await pedirComo(app, a.token, {
      metodo: 'POST',
      caminho: '/importacoes/planilha',
      formulario: () =>
        formularioDaPlanilha(bytesPlanilha, [
          { valor: 'C6', meioPagamentoId: a.meio, responsavelId: a.titular },
          { valor: 'Mãe', meioPagamentoId: a.meio, responsavelId: a.titular },
        ]),
    });
    expect(importacao.status).toBe(201);
    const meta = await pedirComo(app, a.token, {
      metodo: 'PUT',
      caminho: '/reserva/meta',
      corpo: { tipo: 'VALOR', valor: 50000 },
    });
    expect(meta.status).toBe(200);
    type Exportacao = { dados: Record<string, Item[]> };
    const exportar = async (u: UsuarioComToken, caminho = '/eu/exportacao') => {
      const antes = marcaDeErros();
      const r = await pedirComo(app, u.token, { metodo: 'GET', caminho });
      if (r.status === 500) throw new Error(`500 em ${caminho}: ${errosDoApp(antes)}`);
      expect(r.status).toBe(200);
      const texto = await r.text();
      return { texto, dto: JSON.parse(texto) as Exportacao };
    };
    const deA = await exportar(a);
    expect(deA.texto).toContain(estabelecimento);
    // Importação e meta de A: ids lidos da própria exportação (controle positivo).
    for (const secao of ['importacoes', 'metasReserva']) {
      const itens = deA.dto.dados[secao] ?? [];
      expect(itens, secao).toHaveLength(1);
      idsA[secao] = (itens[0] as Item).id;
    }
    for (const [secao, id] of Object.entries(idsA))
      expect(ids(deA.dto.dados[secao] ?? []), secao).toContain(id);
    for (const u of [b, adminC]) {
      // Query string com o id de A é ignorada: o usuário vem só do token.
      for (const caminho of ['/eu/exportacao', `/eu/exportacao?usuarioId=${a.usuario.id}`]) {
        const { texto, dto } = await exportar(u, caminho);
        expect(texto).not.toContain(estabelecimento);
        for (const [secao, id] of Object.entries(idsA)) {
          expect(ids(dto.dados[secao] ?? []), `${caminho} ${secao}`).not.toContain(id);
        }
        expect(dto.dados.importacoes, caminho).toEqual([]);
        expect(dto.dados.metasReserva, caminho).toEqual([]);
        expect((dto as unknown as { conta: { email: string } }).conta.email).toBe(u.usuario.email);
      }
    }
  });

  test('Idempotency-Key igual em A e B gera dois lançamentos, sem 409', async () => {
    const { app, a, b } = await montar();
    const chave = { 'Idempotency-Key': `chave-${crypto.randomUUID()}` };
    const ra = await pedirComo(app, a.token, lancamento(a), chave);
    const rb = await pedirComo(app, b.token, lancamento(b), chave);
    expect(ra.status).toBe(201);
    expect(rb.status).toBe(201);
    expect((await json<{ id: number }>(ra)).id).not.toBe((await json<{ id: number }>(rb)).id);
  });

  test('PUT /preferencias de B não altera as de A', async () => {
    const { app, a, b } = await montar();
    const ler = { metodo: 'GET' as const, caminho: '/preferencias' };
    const antes = await json(await pedirComo(app, a.token, ler));
    const atual = await json<Record<string, unknown>>(await pedirComo(app, b.token, ler));
    const r = await pedirComo(app, b.token, {
      metodo: 'PUT',
      caminho: '/preferencias',
      corpo: { ...atual, toleranciaDias: 7, usarLlm: !atual.usarLlm },
    });
    expect(r.status).toBe(200);
    expect(await json(await pedirComo(app, a.token, ler))).toEqual(antes);
    const deB = await json<{ toleranciaDias: number }>(await pedirComo(app, b.token, ler));
    expect(deB.toleranciaDias).toBe(7);
  });
  test('importação da planilha (HU-25): mapear meio ou responsável de A responde 404 indistinguível para B e ADMIN C', async () => {
    const { app, a, b, adminC } = await montar();
    const bytes = await planilhaDaFixture();
    for (const u of [b, adminC]) {
      for (const campo of ['meioPagamentoId', 'responsavelId'] as const) {
        const rotas = (id: number): RequisicaoDeTeste[] =>
          ['/importacoes/planilha/previa', '/importacoes/planilha'].map((caminho) => ({
            metodo: 'POST' as const,
            caminho,
            formulario: () =>
              formularioDaPlanilha(bytes, [
                { valor: 'C6', meioPagamentoId: u.meio, responsavelId: u.titular, [campo]: id },
              ]),
          }));
        await esperarNaoEncontradoIndistinguivel(
          app,
          u.token,
          rotas,
          campo === 'meioPagamentoId' ? a.meio : a.titular,
        );
      }
    }
    expect((await listar(app, a, '/lancamentos')).itens).toEqual([]);
  });

  test('importação da planilha: a mesma planilha grava para A e para B, e cada um vê só a sua', async () => {
    const { app, a, b, adminC } = await montar();
    const bytes = await planilhaDaFixture();
    const importar = async (u: UsuarioComToken) => {
      const r = await pedirComo(app, u.token, {
        metodo: 'POST',
        caminho: '/importacoes/planilha',
        formulario: () =>
          formularioDaPlanilha(bytes, [
            { valor: 'C6', meioPagamentoId: u.meio, responsavelId: u.titular },
            { valor: 'Mãe', meioPagamentoId: u.meio, responsavelId: u.titular },
          ]),
      });
      expect(r.status).toBe(201);
      return json<{ importados: number; jaImportados: number }>(r);
    };
    expect(await importar(a)).toMatchObject({ importados: 8, jaImportados: 0 });
    const idsA = ids((await listar(app, a, '/lancamentos?tamanho=100')).itens);
    expect(await importar(b)).toMatchObject({ importados: 8, jaImportados: 0 });
    const idsB = ids((await listar(app, b, '/lancamentos?tamanho=100')).itens);
    expect(idsA).toHaveLength(8);
    expect(idsB).toHaveLength(8);
    expect(idsA.some((id) => idsB.includes(id))).toBe(false);
    expect(ids((await listar(app, a, '/lancamentos?tamanho=100')).itens)).toEqual(idsA);
    expect((await listar(app, adminC, '/lancamentos')).itens).toEqual([]);
  });

  test('importação da fatura (HU-18): meio de A responde 404 indistinguível para B e ADMIN C; listas separadas', async () => {
    const { app, a, b, adminC } = await montar();
    const recurso = RECURSOS_FINANCEIROS.find(
      (r) => r.nome === 'fatura',
    ) as (typeof RECURSOS_FINANCEIROS)[number];
    const idA = await recurso.criar(app, a.token);
    const { itens: meiosA } = await listar(app, a, '/meios-pagamento');
    const creditoA = (meiosA.find((m) => (m as unknown as { tipo: string }).tipo === 'CREDITO') as Item).id;
    const bytes = pdfDeFatura(['06/12 OUTRA LOJA 10,00'], '10,00');
    for (const u of [b, adminC]) {
      await esperarNaoEncontradoIndistinguivel(
        app,
        u.token,
        (id) => [
          {
            metodo: 'POST',
            caminho: '/faturas/importar',
            formulario: () => formularioDaFatura(bytes, { meioPagamentoId: id }),
          },
        ],
        creditoA,
      );
      expect(ids((await listar(app, u, '/faturas')).itens)).not.toContain(idA);
    }
    expect(ids((await listar(app, a, '/faturas')).itens)).toEqual([idA]);
  });

  test('importação da fatura: o mesmo PDF importado por A e por B cria uma fatura para cada', async () => {
    const { app, a, b } = await montar();
    const bytes = pdfDeFatura(['06/12 MESMO PDF 10,00'], '10,00', { idArquivo: crypto.randomUUID() });
    const importar = async (u: UsuarioComToken) => {
      const meio = await json<{ id: number }>(
        await pedirComo(app, u.token, {
          metodo: 'POST',
          caminho: '/meios-pagamento',
          corpo: { nome: 'Crédito igual', tipo: 'CREDITO', diaFechamento: 31, diaVencimento: 7 },
        }),
      );
      const r = await pedirComo(app, u.token, {
        metodo: 'POST',
        caminho: '/faturas/importar',
        formulario: () => formularioDaFatura(bytes, { meioPagamentoId: meio.id }),
      });
      expect(r.status).toBe(201);
      return (await json<{ fatura: { id: number } }>(r)).fatura.id;
    };
    const deA = await importar(a);
    const deB = await importar(b);
    expect(deA).not.toBe(deB);
    expect(ids((await listar(app, a, '/faturas')).itens)).toEqual([deA]);
    expect(ids((await listar(app, b, '/faturas')).itens)).toEqual([deB]);
  });

  test('conferência (HU-20): B com a própria fatura não alcança item, lançamento nem responsável de A', async () => {
    const { app, a, b, adminC } = await montar();
    const recurso = RECURSOS_FINANCEIROS.find(
      (r) => r.nome === 'fatura',
    ) as (typeof RECURSOS_FINANCEIROS)[number];
    type Conferencia = { itens: { id: number; status: string }[] };
    const primeiroItem = async (u: UsuarioComToken, faturaId: number) =>
      (
        (
          await json<Conferencia>(
            await pedirComo(app, u.token, { metodo: 'GET', caminho: `/faturas/${faturaId}` }),
          )
        ).itens[0] as { id: number }
      ).id;
    const faturaA = await recurso.criar(app, a.token);
    const faturaB = await recurso.criar(app, b.token);
    const itemA = await primeiroItem(a, faturaA);
    const itemB = await primeiroItem(b, faturaB);
    const lancamentoA = (await json<Item>(await pedirComo(app, a.token, lancamento(a)))).id;
    const rotasDoItemA = (faturaId: number): RequisicaoDeTeste[] => [
      { metodo: 'GET', caminho: `/faturas/${faturaId}/itens/${itemA}/candidatos` },
      { metodo: 'PATCH', caminho: `/faturas/${faturaId}/itens/${itemA}`, corpo: { acao: 'IGNORAR' } },
    ];
    // Controle positivo: A alcança o próprio item pelas duas rotas (IGNORAR repetido é noop).
    for (const rota of rotasDoItemA(faturaA)) {
      expect((await pedirComo(app, a.token, rota)).status, `${rota.metodo} ${rota.caminho}`).toBe(200);
    }
    const antes = await json(await pedirComo(app, a.token, recurso.ler(faturaA)));
    // Fatura e item reais de A: B e ADMIN C recebem 404 igual ao da fatura inexistente.
    for (const intruso of [b, adminC]) {
      await esperarNaoEncontradoIndistinguivel(app, intruso.token, rotasDoItemA, faturaA);
    }

    // Controle positivo: B alcança o próprio item.
    const proprio = await pedirComo(app, b.token, {
      metodo: 'GET',
      caminho: `/faturas/${faturaB}/itens/${itemB}/candidatos`,
    });
    expect(proprio.status).toBe(200);
    // Item de A na fatura de B: 404 igual ao item inexistente.
    await esperarNaoEncontradoIndistinguivel(
      app,
      b.token,
      (id) => [
        { metodo: 'GET', caminho: `/faturas/${faturaB}/itens/${id}/candidatos` },
        { metodo: 'PATCH', caminho: `/faturas/${faturaB}/itens/${id}`, corpo: { acao: 'IGNORAR' } },
      ],
      itemA,
    );
    // VINCULAR ao lançamento de A e CRIAR com o responsável de A: 404 indistinguível.
    await esperarNaoEncontradoIndistinguivel(
      app,
      b.token,
      (id) => [
        {
          metodo: 'PATCH',
          caminho: `/faturas/${faturaB}/itens/${itemB}`,
          corpo: { acao: 'VINCULAR', lancamentoId: id },
        },
      ],
      lancamentoA,
    );
    await esperarNaoEncontradoIndistinguivel(
      app,
      b.token,
      (id) => [
        {
          metodo: 'PATCH',
          caminho: `/faturas/${faturaB}/itens/${itemB}`,
          corpo: { acao: 'CRIAR_LANCAMENTO', responsavelId: id },
        },
      ],
      a.titular,
    );
    const daB = await json<Conferencia>(
      await pedirComo(app, b.token, { metodo: 'GET', caminho: `/faturas/${faturaB}` }),
    );
    expect(daB.itens[0]?.status).toBe('SO_NA_FATURA');
    expect(await json(await pedirComo(app, a.token, recurso.ler(faturaA)))).toEqual(antes);
    const l = await json<{ conferido: boolean }>(
      await pedirComo(app, a.token, { metodo: 'GET', caminho: `/lancamentos/${lancamentoA}` }),
    );
    expect(l.conferido).toBe(false);
  });

  test('fechar e reabrir (HU-22): fatura real de A, aberta e fechada, responde 404 indistinguível para B e ADMIN C', async () => {
    const { app, a, b, adminC } = await montar();
    const recurso = RECURSOS_FINANCEIROS.find(
      (r) => r.nome === 'fatura',
    ) as (typeof RECURSOS_FINANCEIROS)[number];
    const faturaA = await recurso.criar(app, a.token);
    const ler = async () =>
      json<{ fatura: { status: string } }>(await pedirComo(app, a.token, recurso.ler(faturaA)));
    const rotas = (id: number): RequisicaoDeTeste[] => [
      { metodo: 'POST', caminho: `/faturas/${id}/fechar`, corpo: { nota: 'Intruso' } },
      { metodo: 'POST', caminho: `/faturas/${id}/reabrir` },
    ];
    for (const intruso of [b, adminC])
      await esperarNaoEncontradoIndistinguivel(app, intruso.token, rotas, faturaA);
    expect((await ler()).fatura.status).toBe('EM_CONFERENCIA');

    // A ignora o único item e fecha (controle positivo); os intrusos não reabrem.
    const { itens } = await json<{ itens: { id: number }[] }>(
      await pedirComo(app, a.token, recurso.ler(faturaA)),
    );
    const ignorar = await pedirComo(app, a.token, {
      metodo: 'PATCH',
      caminho: `/faturas/${faturaA}/itens/${(itens[0] as { id: number }).id}`,
      corpo: { acao: 'IGNORAR', nota: 'teste' },
    });
    expect(ignorar.status).toBe(200);
    const fechar = await pedirComo(app, a.token, {
      metodo: 'POST',
      caminho: `/faturas/${faturaA}/fechar`,
      corpo: { nota: 'Diferença conhecida' },
    });
    expect(fechar.status).toBe(200);
    for (const intruso of [b, adminC])
      await esperarNaoEncontradoIndistinguivel(app, intruso.token, rotas, faturaA);
    expect((await ler()).fatura.status).toBe('FECHADA');
  });

  test('excluir fatura: DELETE da fatura de A responde 404 indistinguível para B e ADMIN C e nada muda', async () => {
    const { app, a, b, adminC } = await montar();
    const recurso = RECURSOS_FINANCEIROS.find(
      (r) => r.nome === 'fatura',
    ) as (typeof RECURSOS_FINANCEIROS)[number];
    const faturaA = await recurso.criar(app, a.token);
    const antes = await json(await pedirComo(app, a.token, recurso.ler(faturaA)));
    const rotas = (id: number): RequisicaoDeTeste[] => [{ metodo: 'DELETE', caminho: `/faturas/${id}` }];
    for (const intruso of [b, adminC])
      await esperarNaoEncontradoIndistinguivel(app, intruso.token, rotas, faturaA);
    expect(await json(await pedirComo(app, a.token, recurso.ler(faturaA)))).toEqual(antes);
    // Controle positivo: A exclui.
    expect((await pedirComo(app, a.token, { metodo: 'DELETE', caminho: `/faturas/${faturaA}` })).status).toBe(
      204,
    );
    expect((await pedirComo(app, a.token, recurso.ler(faturaA))).status).toBe(404);
  });
});
