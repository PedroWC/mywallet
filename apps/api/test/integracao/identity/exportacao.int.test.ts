import { describe, expect, test } from 'bun:test';
import { Writable } from 'node:stream';
import type { EventoAuditoriaDto, ExportacaoDadosDto, PaginaDto, SecaoExportacao } from '@extrato/shared';
import type { Logger } from 'pino';
import { criarLogger } from '../../../src/infra/logger';
import { UnitOfWorkOracle } from '../../../src/infra/oracle/unit-of-work';
import { OnboardingOracle } from '../../../src/modules/registry/infra/onboarding-oracle';
import { dataNoFuso, FUSO_PADRAO, ok } from '../../../src/shared-kernel';
import { formularioDaFatura, pdfDeFatura } from '../../support/fatura';
import { formularioDaPlanilha, planilhaDaFixture } from '../../support/importacao';
import {
  pedirComo,
  RECURSOS_FINANCEIROS,
  type RequisicaoDeTeste,
  type UsuarioComToken,
  usuariosComOnboarding,
} from '../../support/isolamento';
import { consultar, obterOracleDeTeste } from '../../support/oracle';
import { relogioAjustavel } from '../../support/relogio';
import { criarAppDeTeste, criarUsuarioDeTeste, emitirAccessToken, errosDoApp } from '../../support/usuarios';

type App = Awaited<ReturnType<typeof criarAppDeTeste>>;

const SECOES: SecaoExportacao[] = [
  'preferencias',
  'meiosPagamento',
  'responsaveis',
  'categorias',
  'lancamentos',
  'recorrencias',
  'parcelamentos',
  'faturas',
  'acertos',
  'metasReserva',
  'importacoes',
];

const recurso = (nome: string) =>
  RECURSOS_FINANCEIROS.find((r) => r.nome === nome) as (typeof RECURSOS_FINANCEIROS)[number];

/** Requisição que falha mostrando os erros do app desde ela, se vier 500. */
async function pedir(app: App, token: string, r: RequisicaoDeTeste): Promise<Response> {
  const antes = errosDoApp().length;
  const res = await pedirComo(app, token, r);
  if (res.status === 500) {
    throw new Error(`500 em ${r.metodo} ${r.caminho}: ${errosDoApp().slice(antes)}`);
  }
  return res;
}

async function criado(app: App, token: string, r: RequisicaoDeTeste): Promise<number> {
  const res = await pedir(app, token, r);
  expect(res.status, `${r.metodo} ${r.caminho}`).toBe(201);
  return ((await res.json()) as { id: number }).id;
}

const exportar = (app: App, token: string) => pedir(app, token, { metodo: 'GET', caminho: '/eu/exportacao' });

type Povoado = {
  sufixo: string;
  responsavel: number;
  categoria: number;
  simples: number;
  comReserva: number;
  recorrencia: number;
  parcelamento: number;
  fatura: number;
  acerto: number;
  hashPdf: string;
};

/** Povoa todas as seções do usuário (HU-27 #1). */
async function povoar(app: App, u: UsuarioComToken): Promise<Povoado> {
  const { pool } = await obterOracleDeTeste();
  const sufixo = crypto.randomUUID().slice(0, 8);
  const token = u.token;
  const responsavel = await criado(app, token, {
    metodo: 'POST',
    caminho: '/responsaveis',
    corpo: { nome: `Resp ${sufixo}` },
  });
  const categoria = await criado(app, token, {
    metodo: 'POST',
    caminho: '/categorias',
    corpo: { nome: `Cat ${sufixo}` },
  });
  const lancar = (extra: object) =>
    criado(app, token, {
      metodo: 'POST',
      caminho: '/lancamentos',
      corpo: {
        valor: 4321,
        estabelecimento: `Exporta ${sufixo}`,
        data: '2026-12-05',
        competencia: '2026-12',
        meioPagamentoId: u.meio,
        responsavelId: responsavel,
        categoriaId: categoria,
        ...extra,
      },
    });
  const simples = await lancar({});
  const comReserva = await lancar({ estabelecimento: `Reserva ${sufixo}`, pagoComReserva: true });
  const recorrencia = await recurso('recorrência').criar(app, token);
  const geracao = await pedir(app, token, {
    metodo: 'POST',
    caminho: '/recorrencias/geracao',
    corpo: { competencia: '2026-12' },
  });
  expect(geracao.status).toBe(200);
  const parcelamento = await recurso('parcelamento').criar(app, token);
  const meioCredito = await criado(app, token, {
    metodo: 'POST',
    caminho: '/meios-pagamento',
    corpo: { nome: `Crédito ${sufixo}`, tipo: 'CREDITO', diaFechamento: 31, diaVencimento: 7 },
  });
  const pdf = pdfDeFatura([`05/12 FATURA ${sufixo.toUpperCase()} 12,34`], '12,34', { idArquivo: sufixo });
  const resFatura = await pedir(app, token, {
    metodo: 'POST',
    caminho: '/faturas/importar',
    formulario: () => formularioDaFatura(pdf, { meioPagamentoId: meioCredito, competencia: '2026-12' }),
  });
  expect(resFatura.status).toBe(201);
  const fatura = ((await resFatura.json()) as { fatura: { id: number } }).fatura.id;
  const [linhaHash] = await consultar<{ HASH_ARQUIVO: string }>(
    pool,
    'SELECT hash_arquivo FROM fatura WHERE id = :id',
    { id: fatura },
  );
  const acerto = await recurso('acerto').criar(app, token);
  const meta = await pedir(app, token, {
    metodo: 'PUT',
    caminho: '/reserva/meta',
    corpo: { tipo: 'VALOR', valor: 50000 },
  });
  expect(meta.status).toBe(200);
  return {
    sufixo,
    responsavel,
    categoria,
    simples,
    comReserva,
    recorrencia,
    parcelamento,
    fatura,
    acerto,
    hashPdf: (linhaHash as { HASH_ARQUIVO: string }).HASH_ARQUIVO.trim(),
  };
}

/** Importa a planilha da fixture mapeando os proprietários para o meio e o titular do usuário. */
async function importarPlanilha(app: App, u: UsuarioComToken): Promise<void> {
  const bytes = await planilhaDaFixture();
  const res = await pedir(app, u.token, {
    metodo: 'POST',
    caminho: '/importacoes/planilha',
    formulario: () =>
      formularioDaPlanilha(bytes, [
        { valor: 'C6', meioPagamentoId: u.meio, responsavelId: u.titular },
        { valor: 'Mãe', meioPagamentoId: u.meio, responsavelId: u.titular },
      ]),
  });
  expect(res.status).toBe(201);
}

async function montar(opcoes: { logger?: Logger } = {}) {
  const { pool } = await obterOracleDeTeste();
  const app = await criarAppDeTeste(opcoes.logger ? { logger: opcoes.logger } : {});
  return { app, pool, ...(await usuariosComOnboarding(app, pool)) };
}

type Item = Record<string, unknown> & { id: number };
const idsDe = (dto: ExportacaoDadosDto, secao: SecaoExportacao) =>
  (dto.dados[secao] as Item[]).map((i) => i.id);

const CAMPOS_DE_VALOR = ['valor', 'valorPadrao', 'valorParcela', 'total', 'diferencaExtracao'];

function valoresDe(x: unknown, saida: unknown[] = []): unknown[] {
  if (Array.isArray(x)) for (const i of x) valoresDe(i, saida);
  else if (x !== null && typeof x === 'object') {
    for (const [k, v] of Object.entries(x)) {
      if (CAMPOS_DE_VALOR.includes(k) && v !== null) saida.push(v);
      valoresDe(v, saida);
    }
  }
  return saida;
}

describe('exportação dos meus dados (HU-27 #1, RF-CFG-02)', () => {
  test('HU-27 #1: o JSON traz a conta e as 11 seções do próprio usuário, em centavos e sem segredos', async () => {
    const { app, a } = await montar();
    const p = await povoar(app, a);
    await importarPlanilha(app, a);

    const res = await exportar(app, a.token);
    expect(res.status).toBe(200);
    const texto = await res.text();
    const dto = JSON.parse(texto) as ExportacaoDadosDto;
    expect(dto.formato).toBe('extrato-meus-dados');
    expect(dto.versao).toBe(1);
    expect(dto.valoresEm).toBe('centavos');
    expect(Number.isNaN(Date.parse(dto.geradoEm))).toBe(false);
    expect(dto.conta).toMatchObject({ nome: a.usuario.nome, email: a.usuario.email, papel: 'USER' });
    expect(Object.keys(dto.conta).sort()).toEqual(['criadoEm', 'email', 'nome', 'papel']);
    expect(Object.keys(dto.dados).sort()).toEqual([...SECOES].sort());

    const hoje = dataNoFuso(new Date(dto.geradoEm), FUSO_PADRAO);
    expect(res.headers.get('content-disposition')).toBe(
      `attachment; filename="extrato-meus-dados-${hoje}.json"`,
    );
    expect(res.headers.get('cache-control')).toBe('no-store');

    expect(dto.dados.preferencias).toHaveLength(1);
    expect(dto.dados.preferencias[0]).toMatchObject({ toleranciaDias: 2, fuso: 'America/Campo_Grande' });
    expect(idsDe(dto, 'meiosPagamento')).toContain(a.meio);
    expect(idsDe(dto, 'responsaveis')).toEqual(expect.arrayContaining([a.titular, p.responsavel]));
    expect(idsDe(dto, 'categorias')).toEqual(expect.arrayContaining([a.categoria, p.categoria]));
    expect(idsDe(dto, 'recorrencias')).toEqual([p.recorrencia]);
    expect(idsDe(dto, 'parcelamentos')).toEqual([p.parcelamento]);
    expect(idsDe(dto, 'faturas')).toEqual([p.fatura]);
    expect(idsDe(dto, 'acertos')).toEqual([p.acerto]);
    expect(dto.dados.importacoes).toHaveLength(1);
    expect(dto.dados.metasReserva).toEqual([expect.objectContaining({ tipo: 'VALOR', valor: 50000 })]);

    const lancamentos = dto.dados.lancamentos as Item[];
    const porId = new Map(lancamentos.map((l) => [l.id, l]));
    expect(porId.get(p.simples)).toMatchObject({
      tipo: 'DESPESA',
      valor: 4321,
      estabelecimento: `Exporta ${p.sufixo}`,
      meioPagamentoId: a.meio,
      responsavelId: p.responsavel,
      categoriaId: p.categoria,
      pagoComReserva: false,
      conferido: false,
      recorrenciaId: null,
      parcelamentoId: null,
      importacaoId: null,
    });
    expect(porId.get(p.comReserva)).toMatchObject({ pagoComReserva: true });
    expect(lancamentos.filter((l) => l.recorrenciaId === p.recorrencia)).toHaveLength(1);
    const parcelas = lancamentos.filter((l) => l.parcelamentoId === p.parcelamento);
    expect(parcelas.map((l) => l.parcelaNumero)).toEqual([1, 2, 3]);
    const importacaoId = (dto.dados.importacoes[0] as Item).id;
    expect(lancamentos.filter((l) => l.importacaoId === importacaoId).length).toBeGreaterThan(0);
    expect(dto.dados.importacoes[0]).toMatchObject({ arquivoNome: 'extrato_cartao.xlsx' });

    const fatura = dto.dados.faturas[0] as Item & { itens: Item[] };
    expect(fatura.itens).toHaveLength(1);
    expect(fatura.itens[0]).toMatchObject({
      data: '2026-12-05',
      descricaoOriginal: `FATURA ${p.sufixo.toUpperCase()}`,
      valor: 1234,
    });
    expect(fatura.itens[0]).toHaveProperty('lancamentoId');
    expect(fatura.itens[0]).toHaveProperty('status');

    const valores = valoresDe(dto.dados);
    expect(valores.length).toBeGreaterThan(10);
    for (const v of valores) expect(Number.isInteger(v)).toBe(true);

    for (const proibido of [
      'senha_hash',
      'senhaHash',
      p.hashPdf,
      'token',
      'Token',
      'estabelecimentoNormalizado',
      'estabelecimento_normalizado',
      'chaveImportacao',
      'chave_importacao',
      'hashArquivo',
      'descricaoNormalizada',
    ]) {
      expect(texto).not.toContain(proibido);
    }
  });

  test('nome do arquivo usa a data no fuso das preferências do usuário (padrão America/Campo_Grande)', async () => {
    const { pool } = await obterOracleDeTeste();
    // 03:30Z de 16/12: ainda 15/12 em Campo Grande (UTC-4), já 16/12 em São Paulo (UTC-3).
    const relogio = relogioAjustavel('2026-12-16T03:30:00Z');
    const app = await criarAppDeTeste({ relogio });
    const u = await criarUsuarioDeTeste(pool, { nome: 'Fuso Exportação' });
    const r = await new UnitOfWorkOracle(pool).executar(async (cx) => {
      await new OnboardingOracle().garantir(cx, u.id, u.nome);
      return ok(undefined);
    });
    if (!r.ok) throw r.erro;
    const token = await emitirAccessToken(u, relogio);
    const nome = async () =>
      (await pedir(app, token, { metodo: 'GET', caminho: '/eu/exportacao' })).headers.get(
        'content-disposition',
      );
    expect(await nome()).toBe('attachment; filename="extrato-meus-dados-2026-12-15.json"');
    const prefs = (await (
      await pedir(app, token, { metodo: 'GET', caminho: '/preferencias' })
    ).json()) as object;
    const put = await pedir(app, token, {
      metodo: 'PUT',
      caminho: '/preferencias',
      corpo: { ...prefs, fuso: 'America/Sao_Paulo' },
    });
    expect(put.status).toBe(200);
    expect(await nome()).toBe('attachment; filename="extrato-meus-dados-2026-12-16.json"');
  });

  test('a rota não aceita id na URL: /eu/exportacao/:id responde 404', async () => {
    const { app, a, b } = await montar();
    const res = await pedir(app, b.token, { metodo: 'GET', caminho: `/eu/exportacao/${a.usuario.id}` });
    expect(res.status).toBe(404);
  });

  test('sem token: 401', async () => {
    const { app } = await montar();
    const res = await app.request('/api/v1/eu/exportacao', { headers: { 'X-Real-IP': '198.51.100.70' } });
    expect(res.status).toBe(401);
  });

  test('auditoria: CONTA_DADOS_EXPORTADOS aparece ao admin com ator e alvo, sem detalhe', async () => {
    const { app, a, adminC } = await montar();
    expect((await exportar(app, a.token)).status).toBe(200);
    const res = await pedir(app, adminC.token, {
      metodo: 'GET',
      caminho: '/admin/auditoria?pagina=1&tamanho=100',
    });
    expect(res.status).toBe(200);
    const { itens } = (await res.json()) as PaginaDto<EventoAuditoriaDto>;
    const evento = itens.find(
      (e) => e.acao === 'CONTA_DADOS_EXPORTADOS' && e.ator?.id === String(a.usuario.id),
    );
    expect(evento).toBeDefined();
    expect(evento?.alvo?.id).toBe(String(a.usuario.id));
    expect(evento?.detalhe).toBeNull();
  });

  test('log: nenhum estabelecimento nem valor exportado vai ao log', async () => {
    const linhas: string[] = [];
    const destino = new Writable({
      write(chunk, _enc, feito) {
        linhas.push(...String(chunk).split('\n').filter(Boolean));
        feito();
      },
    });
    const { app, a } = await montar({ logger: criarLogger('debug', destino) });
    const p = await povoar(app, a);
    const inicio = linhas.length;
    const res = await exportar(app, a.token);
    expect(res.status).toBe(200);
    await res.text();
    const doExport = linhas.slice(inicio);
    expect(doExport.length).toBeGreaterThan(0);
    for (const linha of doExport) {
      const { request_id: _r, time: _t, pid: _p, hostname: _h, ...resto } = JSON.parse(linha);
      const texto = JSON.stringify(resto);
      for (const proibido of [
        p.sufixo,
        'Exporta',
        'Reserva ',
        '43.21',
        '43,21',
        '12.34',
        '12,34',
        p.hashPdf,
      ]) {
        expect(texto).not.toContain(proibido);
      }
    }
  });

  test('limite: a 6ª exportação na mesma hora responde 429 MUITAS_REQUISICOES', async () => {
    const { app, a, b } = await montar();
    for (let i = 0; i < 5; i += 1) {
      const res = await exportar(app, a.token);
      expect(res.status, `exportação ${i + 1}`).toBe(200);
      await res.text();
    }
    const sexta = await exportar(app, a.token);
    expect(sexta.status).toBe(429);
    expect(((await sexta.json()) as { code: string }).code).toBe('MUITAS_REQUISICOES');
    // O limite é por usuário: B continua exportando.
    expect((await exportar(app, b.token)).status).toBe(200);
  });
});
