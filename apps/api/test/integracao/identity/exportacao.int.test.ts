import { describe, expect, test } from 'bun:test';
import { Writable } from 'node:stream';
import type { EventoAuditoriaDto, ExportacaoDadosDto, PaginaDto, SecaoExportacao } from '@extrato/shared';
import type { Logger } from 'pino';
import { criarLogger } from '../../../src/infra/logger';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { OnboardingPostgres } from '../../../src/modules/registry/infra/onboarding-postgres';
import { dataNoFuso, FUSO_PADRAO, ok } from '../../../src/shared-kernel';
import { usuariosComOnboarding } from '../../support/isolamento';
import { obterBancoDeTeste } from '../../support/postgres';
import { importarPlanilha, pedir, povoar } from '../../support/povoamento';
import { relogioAjustavel } from '../../support/relogio';
import { criarAppDeTeste, criarUsuarioDeTeste, emitirAccessToken } from '../../support/usuarios';

type App = Awaited<ReturnType<typeof criarAppDeTeste>>;

const SECOES: SecaoExportacao[] = [
  'preferencias',
  'meiosPagamento',
  'responsaveis',
  'categorias',
  'veiculos',
  'abastecimentos',
  'lancamentos',
  'lancamentosExcluidos',
  'divisoes',
  'etiquetas',
  'vinculosEtiqueta',
  'recorrencias',
  'parcelamentos',
  'faturas',
  'acertos',
  'metasReserva',
  'tetosCategoria',
  'importacoes',
  'tokensApi',
  'assinatura',
  'cobrancas',
  'aceitesTermos',
];

async function montar(opcoes: { logger?: Logger } = {}) {
  const { pool } = await obterBancoDeTeste();
  const app = await criarAppDeTeste(opcoes.logger ? { logger: opcoes.logger } : {});
  return { app, pool, ...(await usuariosComOnboarding(app, pool)) };
}

const exportar = (app: App, token: string) => pedir(app, token, { metodo: 'GET', caminho: '/eu/exportacao' });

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
  test('T2-O1 CA-10: tokens de API entram na exportação sem segredo nem hash, só do próprio usuário', async () => {
    const { app, a, b } = await montar();
    const criar = async (token: string, nome: string) => {
      const r = await pedir(app, token, {
        metodo: 'POST',
        caminho: '/tokens-api',
        corpo: { nome, validadeDias: 30, escopos: ['cadastros:ler'] },
      });
      expect(r.status).toBe(201);
      return (await r.json()) as { token: string; id: number };
    };
    const meu = await criar(a.token, 'Agente da Ana');
    await criar(b.token, 'Agente do Bruno');
    const texto = await (await exportar(app, a.token)).text();
    const dto = JSON.parse(texto) as ExportacaoDadosDto;
    expect(dto.dados.tokensApi).toHaveLength(1);
    const item = dto.dados.tokensApi[0] as Record<string, unknown>;
    expect(item).toMatchObject({ id: meu.id, nome: 'Agente da Ana', escopos: ['cadastros:ler'] });
    expect(Object.keys(item).sort()).toEqual(
      ['criadoEm', 'escopos', 'expiraEm', 'id', 'nome', 'prefixo', 'revogadoEm', 'ultimoUsoEm'].sort(),
    );
    expect(texto).not.toContain(meu.token);
    expect(texto).not.toContain('token_hash');
    expect(texto).not.toContain('Agente do Bruno');
  });

  test('T2-O4 CA-P14: a exportação traz a assinatura do próprio usuário, e só dele', async () => {
    const { app, pool, a, b } = await montar();
    await pool.query(`UPDATE assinatura SET limites_extra = '{"etiquetas":7}'::jsonb WHERE usuario_id = $1`, [
      b.usuario.id,
    ]);
    const dto = (await (await exportar(app, a.token)).json()) as ExportacaoDadosDto;
    const itens = dto.dados.assinatura as unknown as { limitesExtra?: Record<string, number> }[];
    expect(itens).toHaveLength(1);
    expect(JSON.stringify(itens)).not.toContain('"etiquetas":7');
  });

  test('C-01 CA-10: a cópia de lançamento excluído que ainda existe entra na exportação, só a do próprio usuário', async () => {
    const { app, a, b } = await montar();
    const p = await povoar(app, a);
    const doB = await povoar(app, b);
    const antes = JSON.parse(await (await exportar(app, a.token)).text()) as ExportacaoDadosDto;
    const dividido = (antes.dados.divisoes[0] as { lancamentoId: number }).lancamentoId;
    for (const [token, id] of [
      [a.token, p.simples],
      [a.token, p.comReserva],
      [a.token, dividido],
      [b.token, doB.simples],
    ] as const) {
      const r = await pedir(app, token, { metodo: 'DELETE', caminho: `/lancamentos/${id}` });
      expect(r.status).toBe(204);
    }
    const texto = await (await exportar(app, a.token)).text();
    const dto = JSON.parse(texto) as ExportacaoDadosDto;
    expect(dto.dados.lancamentosExcluidos).toEqual([
      expect.objectContaining({
        id: p.simples,
        tipo: 'DESPESA',
        data: '2026-12-05',
        competencia: '2026-12',
        estabelecimento: `Exporta ${p.sufixo}`,
        valor: 4321,
        excluidoEm: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
        divisoes: [],
        etiquetaIds: [],
        abastecimento: {
          veiculoId: p.veiculo,
          odometroKm: 45000,
          precoLitroMilesimos: 5899,
          litrosMl: 33904,
          combustivel: 'GASOLINA',
          tanqueCheio: true,
        },
      }),
      expect.objectContaining({
        id: p.comReserva,
        pagoComReserva: true,
        divisoes: [],
        etiquetaIds: [p.etiqueta],
        abastecimento: null,
      }),
      expect.objectContaining({
        id: dividido,
        valor: 1001,
        divisoes: [
          { responsavelId: p.responsavel, valor: 501 },
          { responsavelId: a.titular, valor: 500 },
        ],
      }),
    ]);
    expect(texto).not.toContain(doB.sufixo);
    expect(texto).not.toContain('normalizado');
  });

  test('HU-27 #1: o JSON traz a conta e as seções do próprio usuário, em centavos e sem segredos', async () => {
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
    expect(idsDe(dto, 'veiculos')).toEqual([p.veiculo]);
    expect(dto.dados.abastecimentos).toEqual([
      {
        lancamentoId: p.simples,
        veiculoId: p.veiculo,
        odometroKm: 45000,
        precoLitroMilesimos: 5899,
        litrosMl: 33904,
        combustivel: 'GASOLINA',
        tanqueCheio: true,
      },
    ]);
    // T2-O3 #10 CA-D14: a divisão entra na exportação, em centavos.
    const dividido = (dto.dados.lancamentos as Item[]).find((l) =>
      String(l.estabelecimento).startsWith('Dividido'),
    );
    expect(dto.dados.divisoes).toEqual([
      { lancamentoId: dividido?.id, responsavelId: p.responsavel, valor: 501 },
      { lancamentoId: dividido?.id, responsavelId: a.titular, valor: 500 },
    ]);
    // T2-O3 #8 CA-E11: etiquetas e vínculos entram na exportação.
    expect((dto.dados.etiquetas as Item[]).map((e) => e.id)).toEqual([p.etiqueta]);
    expect(dto.dados.vinculosEtiqueta).toEqual([{ lancamentoId: p.comReserva, etiquetaId: p.etiqueta }]);
    expect(idsDe(dto, 'recorrencias')).toEqual([p.recorrencia]);
    expect(idsDe(dto, 'parcelamentos')).toEqual([p.parcelamento]);
    expect(idsDe(dto, 'faturas')).toEqual([p.fatura]);
    expect(idsDe(dto, 'acertos')).toEqual([p.acerto]);
    expect(dto.dados.importacoes).toHaveLength(1);
    expect(dto.dados.tetosCategoria).toEqual([
      expect.objectContaining({ categoriaId: p.categoria, valor: 80000 }),
    ]);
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
      // Credenciais: a seção `tokensApi` só traz metadados (CA-10), nunca segredo, hash nem refresh.
      'token_hash',
      'tokenHash',
      'accessToken',
      'refresh',
      'ext_',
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
    const { pool } = await obterBancoDeTeste();
    // 03:30Z de 16/12: ainda 15/12 em Campo Grande (UTC-4), já 16/12 em São Paulo (UTC-3).
    const relogio = relogioAjustavel('2026-12-16T03:30:00Z');
    const app = await criarAppDeTeste({ relogio });
    const u = await criarUsuarioDeTeste(pool, { nome: 'Fuso Exportação' });
    const r = await new UnitOfWorkPostgres(pool).executar(async (cx) => {
      await new OnboardingPostgres().garantir(cx, u.id, u.nome);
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
        'Exporta ',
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
