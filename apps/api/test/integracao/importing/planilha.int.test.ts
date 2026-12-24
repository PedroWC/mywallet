import { describe, expect, test } from 'bun:test';
import { Writable } from 'node:stream';
import type { PreviaPlanilhaDto, ResultadoImportacaoDto } from '@extrato/shared';
import { mapeamentoPlanilhaSchema } from '@extrato/shared';
import { criarLogger } from '../../../src/infra/logger';
import type { Conexao } from '../../../src/infra/postgres/conexao';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import type { DepsImporting } from '../../../src/modules/importing/application/deps';
import { ImportarPlanilha } from '../../../src/modules/importing/application/importar-planilha';
import { criarDepsImporting } from '../../../src/modules/importing/composicao';
import { ImportacaoRepositorioPostgres } from '../../../src/modules/importing/infra/importacao-repositorio-postgres';
import type { LancamentoImportado } from '../../../src/modules/ledger/application/importacao-lancamentos';
import { GravadorDeImportadosPostgres } from '../../../src/modules/ledger/infra/gravador-importados-postgres';
import { criarConsultaCadastros } from '../../../src/modules/registry/application/consulta-cadastros';
import { criarRepositoriosRegistry } from '../../../src/modules/registry/infra/repositorios-postgres';
import { ok } from '../../../src/shared-kernel';
import {
  abasDaFixture,
  CABECALHO,
  formularioDaPlanilha,
  type ItemMapa,
  planilhaDaFixture,
  zipMinimo,
} from '../../support/importacao';
import { montarLedger } from '../../support/ledger-http';
import { gerarPlanilhaSintetica } from '../../support/planilha-sintetica';
import { consultar } from '../../support/postgres';

type Ledger = Awaited<ReturnType<typeof montarLedger>>;
type Item = { id: number };
type Lanc = {
  id: number;
  tipo: string;
  estabelecimento: string;
  valor: number;
  data: string;
  competencia: string;
  competenciaManual: boolean;
  conferido: boolean;
  pagoComReserva: boolean;
  categoriaId: number | null;
  responsavelId: number;
  meioPagamentoId: number;
};

const corpo = async <T>(res: Response) => (await res.json()) as T;

async function criarMae(l: Ledger): Promise<number> {
  const res = await l.pedir('POST', '/responsaveis', { nome: 'Mãe' });
  expect(res.status).toBe(201);
  return (await corpo<Item>(res)).id;
}

function mapaCompleto(l: Ledger, mae: number): ItemMapa[] {
  return [
    { valor: 'C6', meioPagamentoId: l.credito, responsavelId: l.titular },
    { valor: 'Mãe', meioPagamentoId: l.credito, responsavelId: mae },
    { valor: 'S', meioPagamentoId: null, responsavelId: null, ignorar: true },
  ];
}

const contarLanc = (l: Ledger) =>
  l.contar('SELECT COUNT(*) AS n FROM lancamento WHERE usuario_id = :u', { u: l.u.id });
const contarImportacoes = (l: Ledger) =>
  l.contar('SELECT COUNT(*) AS n FROM importacao WHERE usuario_id = :u', { u: l.u.id });

async function lancamentos(l: Ledger): Promise<Lanc[]> {
  const res = await l.pedir('GET', '/lancamentos?tamanho=100');
  expect(res.status).toBe(200);
  type Dto = Omit<Lanc, 'categoriaId' | 'responsavelId' | 'meioPagamentoId'> & {
    categoria: { id: number } | null;
    responsavel: { id: number };
    meioPagamento: { id: number };
  };
  return (await corpo<{ itens: Dto[] }>(res)).itens.map(
    ({ categoria, responsavel, meioPagamento, ...x }) => ({
      ...x,
      categoriaId: categoria?.id ?? null,
      responsavelId: responsavel.id,
      meioPagamentoId: meioPagamento.id,
    }),
  );
}

async function importar(l: Pick<Ledger, 'pedir'>, bytes: Uint8Array, mapa: ItemMapa[]) {
  const res = await l.pedir('POST', '/importacoes/planilha', formularioDaPlanilha(bytes, mapa));
  expect(res.status).toBe(201);
  return corpo<ResultadoImportacaoDto>(res);
}

describe('importação da planilha (HU-25, UC-14, RN-IMP-01..09)', () => {
  test('HU-25 #1: prévia sem mapeamento lista os proprietários e deixa tudo em pendências', async () => {
    const l = await montarLedger();
    const res = await l.pedir(
      'POST',
      '/importacoes/planilha/previa',
      formularioDaPlanilha(await planilhaDaFixture()),
    );
    expect(res.status).toBe(200);
    const p = await corpo<PreviaPlanilhaDto>(res);
    expect(p.abas).toEqual([
      { nome: 'Novembro26', competencia: '2026-11', linhas: 8 },
      { nome: 'Dezembro26', competencia: '2026-12', linhas: 1 },
    ]);
    expect(p.proprietarios).toEqual([
      { valor: 'C6', linhas: 6 },
      { valor: 'Mãe', linhas: 2 },
      { valor: 'S', linhas: 1 },
    ]);
    expect(p.contagem).toEqual({
      lidas: 10,
      aImportar: 0,
      jaImportadas: 0,
      ignoradas: 1,
      pendencias: 9,
      // Revisão final #11: ambíguas contam só linhas que seriam importadas (sem mapa, nenhuma).
      ambiguas: 0,
    });
    expect(p.problemas.filter((x) => x.motivo === 'SEM_MAPEAMENTO')).toHaveLength(9);
    expect(await contarLanc(l)).toBe(0);
  });

  test('RNF-08: a 11ª leitura no minuto responde 429, somando prévia e importação, e não afeta outra pessoa', async () => {
    const l = await montarLedger();
    const nada = () => formularioDaPlanilha(new Uint8Array([1, 2, 3]));
    for (let i = 0; i < 10; i++) {
      const rota = i % 2 ? '/importacoes/planilha' : '/importacoes/planilha/previa';
      expect((await l.pedir('POST', rota, nada())).status).toBe(i % 2 ? 400 : 422);
    }
    const res = await l.pedir('POST', '/importacoes/planilha', nada());
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).not.toBeNull();
    const outra = await montarLedger();
    expect((await outra.pedir('POST', '/importacoes/planilha/previa', nada())).status).toBe(422);
  });

  test('RNF-08: a mesma pessoa lê uma planilha por vez; a segunda espera a vez', async () => {
    const l = await montarLedger();
    const b = await planilhaDaFixture();
    const pedir = () => l.pedir('POST', '/importacoes/planilha/previa', formularioDaPlanilha(b));
    const status = (await Promise.all([pedir(), pedir()])).map((r) => r.status).sort();
    expect(status).toEqual([200, 200]);
  });

  test('revisão final #11: proprietário repetido no mapeamento (após trim) responde 400', async () => {
    const l = await montarLedger();
    const item = (valor: string) => ({ valor, meioPagamentoId: l.credito, responsavelId: l.titular });
    const res = await l.pedir(
      'POST',
      '/importacoes/planilha/previa',
      formularioDaPlanilha(await planilhaDaFixture(), [item('C6'), item(' C6 ')]),
    );
    expect(res.status).toBe(400);
    expect((await corpo<{ code: string }>(res)).code).toBe('ENTRADA_INVALIDA');
  });

  test('HU-25 #2: prévia com mapeamento conta sem gravar nada', async () => {
    const l = await montarLedger();
    const mae = await criarMae(l);
    const res = await l.pedir(
      'POST',
      '/importacoes/planilha/previa',
      formularioDaPlanilha(await planilhaDaFixture(), mapaCompleto(l, mae)),
    );
    expect(res.status).toBe(200);
    const p = await corpo<PreviaPlanilhaDto>(res);
    expect(p.contagem).toEqual({
      lidas: 10,
      aImportar: 8,
      jaImportadas: 0,
      ignoradas: 2,
      pendencias: 0,
      ambiguas: 1,
    });
    expect(p.problemas).toEqual([
      { aba: 'Novembro26', linha: 7, motivo: 'CATEGORIA_NAO_ENCONTRADA' },
      { aba: 'Novembro26', linha: 11, motivo: 'NEGATIVO_AMBIGUO' },
    ]);
    expect(await contarLanc(l)).toBe(0);
    expect(await contarImportacoes(l)).toBe(0);
  });

  test('HU-25 #3/#6, RN-IMP-03/08/09: importar grava tipos, flags e a competência da aba', async () => {
    const l = await montarLedger();
    const mae = await criarMae(l);
    const r = await importar(l, await planilhaDaFixture(), mapaCompleto(l, mae));
    expect(r).toMatchObject({ importados: 8, jaImportados: 0, ignorados: 2, pendencias: 0 });
    expect(r.importacaoId).toBeGreaterThan(0);

    const itens = await lancamentos(l);
    expect(itens).toHaveLength(8);
    const por = (e: string) => itens.find((i) => i.estabelecimento === e) as Lanc;
    expect(por('Comper')).toMatchObject({
      tipo: 'DESPESA',
      valor: 4590,
      conferido: true,
      categoriaId: l.mercado,
      competencia: '2026-11',
      competenciaManual: false,
      responsavelId: l.titular,
      meioPagamentoId: l.credito,
    });
    expect(por('Salário')).toMatchObject({ tipo: 'RECEITA', valor: 500000, conferido: false });
    expect(por('Cashback C6')).toMatchObject({ tipo: 'ESTORNO', valor: 1250 });
    expect(por('Restaurante Sabor')).toMatchObject({ pagoComReserva: true, categoriaId: l.restaurantes });
    expect(por('Loja Depois do Fechamento')).toMatchObject({
      competencia: '2026-11',
      competenciaManual: true,
      categoriaId: null,
    });
    expect(por('Farmácia Mãe')).toMatchObject({ responsavelId: mae, competencia: '2026-11' });
    expect(por('Padaria Mãe')).toMatchObject({ competencia: '2026-12' });
    expect(por('Ajuste Misterioso')).toMatchObject({ tipo: 'ESTORNO', valor: 1000 });
    expect(itens.some((i) => i.estabelecimento === 'Banca Ignorada')).toBe(false);

    const [imp] = await consultar<{
      STATUS: string;
      ARQUIVO_NOME: string;
      LINHAS_LIDAS: number;
      LINHAS_IMPORTADAS: number;
      RELATORIO: string;
      HASH_ARQUIVO: string;
    }>(
      l.pool,
      `SELECT status, arquivo_nome, linhas_lidas, linhas_importadas, hash_arquivo,
                relatorio::text AS relatorio
           FROM importacao WHERE usuario_id = :u`,
      { u: l.u.id },
    );
    expect(imp).toMatchObject({
      STATUS: 'CONCLUIDA',
      ARQUIVO_NOME: 'extrato_cartao.xlsx',
      LINHAS_LIDAS: 10,
      LINHAS_IMPORTADAS: 8,
    });
    expect(imp?.HASH_ARQUIVO).toMatch(/^[0-9a-f]{64}$/);
    // Relatório só com contagens e { aba, linha, motivo }: nada de valores nem estabelecimentos.
    expect(imp?.RELATORIO).not.toContain('Comper');
    expect(imp?.RELATORIO).not.toContain('4590');
    expect(JSON.parse(imp?.RELATORIO as string).problemas).toContainEqual({
      aba: 'Novembro26',
      linha: 11,
      motivo: 'NEGATIVO_AMBIGUO',
    });
  });

  test('HU-25 #5 / RN-IMP-06: reimportar não duplica; mapear depois um pendente traz só as linhas dele', async () => {
    const l = await montarLedger();
    const mae = await criarMae(l);
    const bytes = await planilhaDaFixture();
    const soC6 = mapaCompleto(l, mae).filter((m) => m.valor !== 'Mãe');
    const primeira = await importar(l, bytes, soC6);
    expect(primeira).toMatchObject({ importados: 6, jaImportados: 0, pendencias: 2 });

    const repetida = await importar(l, bytes, soC6);
    expect(repetida).toMatchObject({ importados: 0, jaImportados: 6, pendencias: 2 });
    expect(await contarLanc(l)).toBe(6);

    const previa = await corpo<PreviaPlanilhaDto>(
      await l.pedir(
        'POST',
        '/importacoes/planilha/previa',
        formularioDaPlanilha(bytes, mapaCompleto(l, mae)),
      ),
    );
    expect(previa.contagem).toMatchObject({ aImportar: 2, jaImportadas: 6 });

    const completa = await importar(l, bytes, mapaCompleto(l, mae));
    expect(completa).toMatchObject({ importados: 2, jaImportados: 6, pendencias: 0 });
    expect(await contarLanc(l)).toBe(8);
    expect((await lancamentos(l)).filter((i) => i.responsavelId === mae)).toHaveLength(2);
    expect(await contarImportacoes(l)).toBe(3);
  });

  test('RN-IMP-06: duas importações simultâneas do mesmo arquivo gravam cada linha uma vez', async () => {
    const l = await montarLedger();
    const outra = { pedir: await l.pedirNaOutraInstancia() };
    const mae = await criarMae(l);
    const bytes = await planilhaDaFixture();
    const [r1, r2] = await Promise.all([
      importar(l, bytes, mapaCompleto(l, mae)),
      importar(outra, bytes, mapaCompleto(l, mae)),
    ]);
    expect((r1 as ResultadoImportacaoDto).importados + (r2 as ResultadoImportacaoDto).importados).toBe(8);
    expect((r1 as ResultadoImportacaoDto).jaImportados + (r2 as ResultadoImportacaoDto).jaImportados).toBe(8);
    expect(await contarLanc(l)).toBe(8);
  });

  test('RNF-20: falha na gravação desfaz tudo (nenhum lançamento e nenhuma importação)', async () => {
    const l = await montarLedger();
    const mae = await criarMae(l);
    const cc = (cx: Conexao, u: number) => criarConsultaCadastros(criarRepositoriosRegistry(cx, u));
    const reais = criarDepsImporting({
      consultaCadastros: cc,
      gravadorDeImportados: (cx, u) => new GravadorDeImportadosPostgres(cx, u, cc(cx, u)),
    });
    const deps: DepsImporting<Conexao> = {
      ...reais,
      gravador: (cx, u) => {
        const g = reais.gravador(cx, u);
        return {
          existentes: (c) => g.existentes(c),
          gravar: async (linhas, id) => {
            await g.gravar(linhas, id);
            throw new Error('falha simulada depois de gravar');
          },
        };
      },
    };
    const caso = new ImportarPlanilha(new UnitOfWorkPostgres(l.pool), deps);
    const mapeamento = mapeamentoPlanilhaSchema.parse({ proprietarios: mapaCompleto(l, mae) });
    await expect(
      caso.rodar(
        { bytes: await planilhaDaFixture(), arquivoNome: 'x.xlsx', mapeamento },
        { usuarioId: l.u.id, papel: 'USER', requestId: 'teste-rollback' },
      ),
    ).rejects.toThrow('falha simulada');
    expect(await contarLanc(l)).toBe(0);
    expect(await contarImportacoes(l)).toBe(0);
  });

  test('CADASTRO_INATIVO: mapear para meio ou responsável inativo responde 422 e nada grava', async () => {
    const l = await montarLedger();
    const mae = await criarMae(l);
    expect((await l.pedir('POST', `/responsaveis/${mae}/inativar`)).status).toBe(200);
    const res = await l.pedir(
      'POST',
      '/importacoes/planilha',
      formularioDaPlanilha(await planilhaDaFixture(), mapaCompleto(l, mae)),
    );
    expect(res.status).toBe(422);
    expect((await corpo<{ code: string }>(res)).code).toBe('CADASTRO_INATIVO');
    expect(await contarLanc(l)).toBe(0);
    expect(await contarImportacoes(l)).toBe(0);
  });

  test('categoria inativa vira pendente de classificação, sem criar categoria', async () => {
    const l = await montarLedger();
    const mae = await criarMae(l);
    expect((await l.pedir('POST', `/categorias/${l.mercado}/inativar`)).status).toBe(200);
    const categoriasAntes = await l.contar('SELECT COUNT(*) AS n FROM categoria WHERE usuario_id = :u', {
      u: l.u.id,
    });
    await importar(l, await planilhaDaFixture(), mapaCompleto(l, mae));
    const comper = (await lancamentos(l)).find((i) => i.estabelecimento === 'Comper') as Lanc;
    expect(comper.categoriaId).toBeNull();
    expect(await l.contar('SELECT COUNT(*) AS n FROM categoria WHERE usuario_id = :u', { u: l.u.id })).toBe(
      categoriasAntes,
    );
  });

  test('linhas sem estabelecimento ou sem proprietário vão ao relatório e não são gravadas', async () => {
    const l = await montarLedger();
    const bytes = await gerarPlanilhaSintetica([
      {
        nome: 'Novembro26',
        linhas: [
          CABECALHO,
          ['06/11/2026', '', 10, 'C6'],
          ['06/11/2026', 'Sem Dono', 10, ''],
          ['06/11/2026', 'Boa', 10, 'C6'],
        ],
      },
    ]);
    const mapa: ItemMapa[] = [{ valor: 'C6', meioPagamentoId: l.contaPropria, responsavelId: l.titular }];
    const res = await l.pedir('POST', '/importacoes/planilha/previa', formularioDaPlanilha(bytes, mapa));
    const p = await corpo<PreviaPlanilhaDto>(res);
    expect(p.proprietarios).toEqual([{ valor: 'C6', linhas: 2 }]);
    expect(p.problemas).toEqual([
      { aba: 'Novembro26', linha: 2, motivo: 'ESTABELECIMENTO_VAZIO' },
      { aba: 'Novembro26', linha: 3, motivo: 'PROPRIETARIO_VAZIO' },
    ]);
    expect(p.contagem).toMatchObject({ lidas: 3, aImportar: 1, pendencias: 2 });
    const r = await importar(l, bytes, mapa);
    expect(r).toMatchObject({ importados: 1, pendencias: 2 });
    expect((await lancamentos(l)).map((i) => i.estabelecimento)).toEqual(['Boa']);
  });

  test('estabelecimento que normaliza para vazio ("-") vai ao relatório na prévia e na importação; as outras entram', async () => {
    const l = await montarLedger();
    const bytes = await gerarPlanilhaSintetica([
      {
        nome: 'Novembro26',
        linhas: [
          CABECALHO,
          ['06/11/2026', '-', 10, 'C6'],
          ['06/11/2026', '***', 10, 'C6'],
          ['06/11/2026', 'Boa', 10, 'C6'],
        ],
      },
    ]);
    const mapa: ItemMapa[] = [{ valor: 'C6', meioPagamentoId: l.contaPropria, responsavelId: l.titular }];
    const esperados: PreviaPlanilhaDto['problemas'] = [
      { aba: 'Novembro26', linha: 2, motivo: 'ESTABELECIMENTO_VAZIO' },
      { aba: 'Novembro26', linha: 3, motivo: 'ESTABELECIMENTO_VAZIO' },
    ];
    const p = await corpo<PreviaPlanilhaDto>(
      await l.pedir('POST', '/importacoes/planilha/previa', formularioDaPlanilha(bytes, mapa)),
    );
    expect(p.problemas).toEqual(esperados);
    expect(p.contagem).toMatchObject({ lidas: 3, aImportar: 1, pendencias: 2 });
    expect(await importar(l, bytes, mapa)).toMatchObject({ importados: 1, pendencias: 2 });
    expect((await lancamentos(l)).map((i) => i.estabelecimento)).toEqual(['Boa']);
  });

  test('estabelecimento > 200 e observação > 500 caracteres são cortados no limite da coluna (documentado)', async () => {
    const l = await montarLedger();
    const longo = `${'Ã'.repeat(250)}`;
    const bytes = await gerarPlanilhaSintetica([
      {
        nome: 'Novembro26',
        linhas: [CABECALHO, ['06/11/2026', longo, 10, 'C6', null, null, 'ó'.repeat(600)]],
      },
    ]);
    const mapa: ItemMapa[] = [{ valor: 'C6', meioPagamentoId: l.contaPropria, responsavelId: l.titular }];
    expect(await importar(l, bytes, mapa)).toMatchObject({ importados: 1 });
    const [linha] = await consultar<{ E: number; O: number }>(
      l.pool,
      'SELECT LENGTH(estabelecimento) AS e, LENGTH(observacao) AS o FROM lancamento WHERE usuario_id = :u',
      { u: l.u.id },
    );
    expect(linha).toEqual({ E: 200, O: 500 });
  });

  test('gravador: erro de lote que não é a chave de importação lança e a UoW desfaz tudo', async () => {
    const l = await montarLedger();
    const cc = (cx: Conexao, u: number) => criarConsultaCadastros(criarRepositoriosRegistry(cx, u));
    const linha = (estabelecimento: string, chave: string): LancamentoImportado => ({
      tipo: 'DESPESA',
      data: '2026-11-06',
      competencia: '2026-11',
      estabelecimento,
      observacao: null,
      valor: 1000,
      meioPagamentoId: l.contaPropria,
      responsavelId: l.titular,
      categoriaId: null,
      pagoComReserva: false,
      conferido: false,
      chaveImportacao: chave.padEnd(64, '0'),
    });
    await expect(
      new UnitOfWorkPostgres(l.pool).executar(async (cx) => {
        const importacaoId = await new ImportacaoRepositorioPostgres(cx, l.u.id).registrar({
          arquivoNome: 'x.xlsx',
          hashArquivo: 'f'.repeat(64),
          linhasLidas: 2,
          linhasImportadas: 0,
          linhasIgnoradas: 0,
          mapeamento: '{}',
          relatorio: '{}',
        });
        // Sem estabelecimento normalizado: not null em estabelecimento_normalizado (não é a chave).
        await new GravadorDeImportadosPostgres(cx, l.u.id, cc(cx, l.u.id)).gravar(
          [linha('Boa', 'a'), linha('-', 'b')],
          importacaoId,
        );
        return ok(undefined);
      }),
    ).rejects.toThrow('estabelecimento_normalizado');
    expect(await contarLanc(l)).toBe(0);
    expect(await contarImportacoes(l)).toBe(0);
  });

  test('mapeamento inválido → 400 ENTRADA_INVALIDA; importar sem mapeamento → 400', async () => {
    const l = await montarLedger();
    const bytes = await planilhaDaFixture();
    for (const [caminho, form] of [
      ['/importacoes/planilha/previa', formularioDaPlanilha(bytes, '{nao é json')],
      ['/importacoes/planilha/previa', formularioDaPlanilha(bytes, '{"proprietarios":[{"valor":1}]}')],
      ['/importacoes/planilha', formularioDaPlanilha(bytes)],
    ] as const) {
      const res = await l.pedir('POST', caminho, form);
      expect(res.status, caminho).toBe(400);
      expect((await corpo<{ code: string }>(res)).code).toBe('ENTRADA_INVALIDA');
    }
    expect(await contarImportacoes(l)).toBe(0);
  });

  describe('Review Focus 4: arquivos hostis são recusados sem gravar e sem conteúdo no log', () => {
    async function comLogCapturado() {
      const linhas: string[] = [];
      const destino = new Writable({
        write(chunk, _enc, feito) {
          linhas.push(...String(chunk).split('\n').filter(Boolean));
          feito();
        },
      });
      const l = await montarLedger({ logger: criarLogger('debug', destino) });
      return { l, linhas };
    }

    /** O log inteiro (sem o request_id, que é aleatório) não pode citar valores, estabelecimentos nem abas. */
    function esperarLogLimpo(linhas: string[]) {
      expect(linhas.length).toBeGreaterThan(0);
      for (const linha of linhas) {
        const { request_id: _r, time: _t, pid: _p, hostname: _h, ...resto } = JSON.parse(linha);
        const texto = JSON.stringify(resto);
        for (const proibido of ['Comper', 'Novembro26', '4590', '45.9', 'Farmácia']) {
          expect(texto).not.toContain(proibido);
        }
      }
    }

    test('importação bem-sucedida: o log só tem contagens', async () => {
      const { l, linhas } = await comLogCapturado();
      const mae = await criarMae(l);
      linhas.length = 0;
      await importar(l, await planilhaDaFixture(), mapaCompleto(l, mae));
      esperarLogLimpo(linhas);
      expect(linhas.some((x) => x.includes('"importados":8'))).toBe(true);
    });

    const casos: [string, () => Promise<Blob | Uint8Array>, number, string][] = [
      [
        'corpo de 6 MB',
        async () => new Blob([new Uint8Array(6 * 1024 * 1024)]),
        413,
        'PLANILHA_MUITO_GRANDE',
      ],
      [
        '.txt renomeado para .xlsx',
        async () => new TextEncoder().encode('Comper;45,90;Novembro26'),
        422,
        'PLANILHA_INVALIDA',
      ],
      [
        'ZIP válido que não é planilha',
        async () => zipMinimo('notas.txt', 'Comper 4590 Novembro26'),
        422,
        'PLANILHA_INVALIDA',
      ],
      [
        'só a aba "Resumo"',
        () =>
          gerarPlanilhaSintetica([
            { nome: 'Resumo', linhas: [CABECALHO, ['06/11/2026', 'Comper', 45.9, 'C6']] },
          ]),
        422,
        'PLANILHA_SEM_ABAS',
      ],
      [
        'aba com 20 mil linhas',
        () =>
          gerarPlanilhaSintetica([
            {
              nome: 'Novembro26',
              linhas: [
                CABECALHO,
                ...Array.from({ length: 20_000 }, (_, i) => ['06/11/2026', 'Comper', 45.9 + i, 'C6']),
              ],
            },
          ]),
        413,
        'PLANILHA_MUITO_GRANDE',
      ],
    ];

    for (const [nome, gerar, status, code] of casos) {
      test(`${nome} → ${status} ${code}`, async () => {
        const { l, linhas } = await comLogCapturado();
        const mae = await criarMae(l);
        const arquivo = await gerar();
        linhas.length = 0;
        for (const caminho of ['/importacoes/planilha/previa', '/importacoes/planilha']) {
          const res = await l.pedir('POST', caminho, formularioDaPlanilha(arquivo, mapaCompleto(l, mae)));
          expect(res.status, caminho).toBe(status);
          expect((await corpo<{ code: string }>(res)).code, caminho).toBe(code);
        }
        expect(await contarLanc(l)).toBe(0);
        expect(await contarImportacoes(l)).toBe(0);
        esperarLogLimpo(linhas);
      });
    }

    test('arquivo ausente → 422 PLANILHA_INVALIDA', async () => {
      const l = await montarLedger();
      const f = new FormData();
      f.append('mapeamento', '{}');
      const res = await l.pedir('POST', '/importacoes/planilha/previa', f);
      expect(res.status).toBe(422);
      expect((await corpo<{ code: string }>(res)).code).toBe('PLANILHA_INVALIDA');
    });
  });

  test('nome do arquivo é cortado em 255 caracteres', async () => {
    const l = await montarLedger();
    const mae = await criarMae(l);
    const nome = `${'a'.repeat(300)}.xlsx`;
    const res = await l.pedir(
      'POST',
      '/importacoes/planilha',
      formularioDaPlanilha(await planilhaDaFixture(), mapaCompleto(l, mae), nome),
    );
    expect(res.status).toBe(201);
    const [linha] = await consultar<{ N: number }>(
      l.pool,
      'SELECT LENGTH(arquivo_nome) AS n FROM importacao WHERE usuario_id = :u',
      { u: l.u.id },
    );
    expect(linha?.N).toBe(255);
  });

  test('abas da fixture são as esperadas (sanidade)', () => {
    expect(abasDaFixture().map((a) => a.nome)).toEqual(['Novembro26', 'Dezembro26', 'Resumo']);
  });
});
