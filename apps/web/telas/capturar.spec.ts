/**
 * Capturas de tela para o README (`bun run telas`). Não é teste de comportamento: povoa uma conta
 * descartável com dados FICTÍCIOS (família genérica: "Eu", "Ana" e "Pai") e salva os PNGs em
 * `docs/imagens/`. As datas são relativas a hoje (três meses: o atual e os dois anteriores).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { corpoDaRecorrencia, corpoDoLancamento } from '../../../scripts/telas-povoamento';
import { gerarPdfSintetico, linhasDeFatura } from '../../api/test/support/pdf-sintetico';
import { credenciais, entrar } from '../e2e/apoio';

/** Meses de histórico (o atual e os 11 anteriores), para a reserva e o relatório anual terem corpo. */
const MESES = Array.from({ length: 12 }, (_, i) => i - 11);

const DESTINO = join(import.meta.dirname, '../../../docs/imagens');
const FUSO = 'America/Campo_Grande';

// ---------------------------------------------------------------- datas

type Hoje = { ano: number; mes: number; dia: number };

function hojeNoFuso(): Hoje {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const v = (t: string) => Number(p.find((x) => x.type === t)?.value);
  return { ano: v('year'), mes: v('month'), dia: v('day') };
}

const dois = (n: number) => String(n).padStart(2, '0');

/** Competência `AAAA-MM` de `delta` meses a partir de hoje (0 = atual, -1 = anterior). */
function competencia(h: Hoje, delta: number): { ano: number; mes: number; texto: string } {
  const total = h.ano * 12 + (h.mes - 1) + delta;
  const ano = Math.floor(total / 12);
  const mes = (total % 12) + 1;
  return { ano, mes, texto: `${ano}-${dois(mes)}` };
}

/** Data civil no mês `delta`; no mês atual, nunca depois de hoje. */
function data(h: Hoje, delta: number, dia: number): string {
  const c = competencia(h, delta);
  const d = delta === 0 ? Math.min(dia, h.dia) : Math.min(dia, 28);
  return `${c.ano}-${dois(c.mes)}-${dois(d)}`;
}

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

// ---------------------------------------------------------------- API

type Api = {
  get<T>(caminho: string): Promise<T>;
  enviar<T>(metodo: 'POST' | 'PUT', caminho: string, corpo: unknown): Promise<T>;
  request: APIRequestContext;
  cabecalhos: Record<string, string>;
};

async function abrirApi(page: Page, email: string, senha: string): Promise<Api> {
  const r = await page.request.post('/api/v1/auth/login', { data: { email, senha } });
  if (!r.ok()) throw new Error(`login via API: ${r.status()} ${await r.text()}`);
  const { accessToken } = (await r.json()) as { accessToken: string };
  const cabecalhos = { Authorization: `Bearer ${accessToken}` };
  const conferir = async <T>(resp: Awaited<ReturnType<APIRequestContext['get']>>, rotulo: string) => {
    if (!resp.ok()) throw new Error(`${rotulo}: ${resp.status()} ${await resp.text()}`);
    return (resp.status() === 204 ? undefined : await resp.json()) as T;
  };
  return {
    request: page.request,
    cabecalhos,
    async get<T>(caminho: string) {
      return conferir<T>(
        await page.request.get(`/api/v1${caminho}`, { headers: cabecalhos }),
        `GET ${caminho}`,
      );
    },
    async enviar<T>(metodo: 'POST' | 'PUT', caminho: string, corpo: unknown) {
      const resp = await page.request.fetch(`/api/v1${caminho}`, {
        method: metodo,
        headers: cabecalhos,
        data: corpo,
      });
      return conferir<T>(resp, `${metodo} ${caminho}`);
    },
  };
}

type Cadastro = { id: number; nome: string };

async function obterOuCriar(api: Api, recurso: string, nome: string, corpo: object): Promise<number> {
  const { itens } = await api.get<{ itens: Cadastro[] }>(`/${recurso}?incluirInativos=true`);
  const existente = itens.find((i) => i.nome === nome);
  if (existente) return existente.id;
  return (await api.enviar<Cadastro>('POST', `/${recurso}`, { nome, ...corpo })).id;
}

// ---------------------------------------------------------------- dados fictícios

type Ids = {
  eu: number;
  ana: number;
  pai: number;
  conta: number;
  nubank: number;
  itau: number;
  pix: number;
  cat: Record<string, number>;
};

async function povoarCadastros(api: Api): Promise<Ids> {
  // Titular do onboarding: renomeado para "Eu".
  const { itens: resp } = await api.get<{ itens: (Cadastro & { titular: boolean })[] }>('/responsaveis');
  const titular = resp.find((r) => r.titular);
  if (!titular) throw new Error('sem responsável titular');
  if (titular.nome !== 'Eu') await api.enviar('PUT', `/responsaveis/${titular.id}`, { nome: 'Eu' });
  const ana = await obterOuCriar(api, 'responsaveis', 'Ana', {});
  const pai = await obterOuCriar(api, 'responsaveis', 'Pai', {});

  // Meio do onboarding ("Conta própria"): vira a conta corrente onde cai o salário.
  const { itens: meios } = await api.get<{ itens: (Cadastro & { tipo: string })[] }>('/meios-pagamento');
  const propria = meios.find((m) => m.nome === 'Conta própria (Pix/débito)' || m.nome === 'Conta corrente');
  if (!propria) throw new Error('sem a conta própria do onboarding');
  await api.enviar('PUT', `/meios-pagamento/${propria.id}`, { nome: 'Conta corrente', tipo: propria.tipo });
  const nubank = await obterOuCriar(api, 'meios-pagamento', 'Nubank', {
    tipo: 'CREDITO',
    diaFechamento: 31,
    diaVencimento: 8,
  });
  const itau = await obterOuCriar(api, 'meios-pagamento', 'Itaú crédito', {
    tipo: 'CREDITO',
    diaFechamento: 31,
    diaVencimento: 10,
  });
  const pix = await obterOuCriar(api, 'meios-pagamento', 'Pix', { tipo: 'PIX' });

  const cat: Record<string, number> = {};
  for (const [nome, grupo] of [
    ['Mercado', 'NECESSIDADES'],
    ['Moradia', 'NECESSIDADES'],
    ['Contas da casa', 'NECESSIDADES'],
    ['Transporte', 'NECESSIDADES'],
    ['Saúde', 'NECESSIDADES'],
    ['Restaurantes', 'DESEJOS'],
    ['Lazer', 'DESEJOS'],
    ['Compras', 'DESEJOS'],
    ['Assinaturas', 'DESEJOS'],
    ['Reserva', 'POUPANCA_DIVIDAS'],
    ['Salário', null],
  ] as const) {
    cat[nome] = await obterOuCriar(api, 'categorias', nome, { grupoOrcamento: grupo });
  }
  return { eu: titular.id, ana, pai, conta: propria.id, nubank, itau, pix, cat };
}

type Lanc = {
  estabelecimento: string;
  valor: number;
  data: string;
  meio: number;
  categoria?: string;
  responsavel?: number;
  tipo?: 'DESPESA' | 'RECEITA' | 'APORTE_RESERVA';
  pagoComReserva?: boolean;
};

async function lancar(api: Api, ids: Ids, l: Lanc): Promise<void> {
  await api.enviar(
    'POST',
    '/lancamentos',
    corpoDoLancamento({
      ...(l.tipo ? { tipo: l.tipo } : {}),
      valor: l.valor,
      data: l.data,
      estabelecimento: l.estabelecimento,
      meio: l.meio,
      categoria: l.categoria ? (ids.cat[l.categoria] ?? null) : null,
      responsavel: l.responsavel ?? ids.eu,
      pagoComReserva: l.pagoComReserva ?? false,
    }),
  );
}

/** Lançamentos variáveis de um mês; `f` varia os valores de um mês para o outro. */
function variaveis(h: Hoje, delta: number, ids: Ids, f: number): Lanc[] {
  const v = (centavos: number) => Math.round(centavos * f);
  const d = (dia: number) => data(h, delta, dia);
  const lista: Lanc[] = [
    { estabelecimento: 'Atacadão', valor: v(48_732), data: d(3), meio: ids.nubank, categoria: 'Mercado' },
    { estabelecimento: 'Feira do bairro', valor: v(6_850), data: d(6), meio: ids.pix, categoria: 'Mercado' },
    {
      estabelecimento: 'Padaria Pão Quente',
      valor: v(2_390),
      data: d(8),
      meio: ids.pix,
      categoria: 'Mercado',
    },
    { estabelecimento: 'Uber', valor: v(3_480), data: d(9), meio: ids.nubank, categoria: 'Transporte' },
    {
      estabelecimento: 'Drogasil',
      valor: v(18_940),
      data: d(11),
      meio: ids.nubank,
      categoria: 'Saúde',
      responsavel: ids.pai,
    },
    {
      estabelecimento: 'Pizzaria Bella Napoli',
      valor: v(12_800),
      data: d(13),
      meio: ids.nubank,
      categoria: 'Restaurantes',
    },
    {
      estabelecimento: 'Renner',
      valor: v(25_990),
      data: d(14),
      meio: ids.nubank,
      categoria: 'Compras',
      responsavel: ids.ana,
    },
    {
      estabelecimento: 'Conta de luz',
      valor: v(21_473),
      data: d(15),
      meio: ids.conta,
      categoria: 'Contas da casa',
    },
  ];
  if (delta !== 0) {
    // O mês atual recebe estes no cartão Itaú, para a fatura (abaixo).
    lista.push(
      {
        estabelecimento: 'Supermercado Comper',
        valor: v(31_245),
        data: d(18),
        meio: ids.itau,
        categoria: 'Mercado',
      },
      {
        estabelecimento: 'Posto Ipiranga',
        valor: v(22_000),
        data: d(20),
        meio: ids.itau,
        categoria: 'Transporte',
      },
      { estabelecimento: 'Cinemark', valor: v(8_600), data: d(23), meio: ids.itau, categoria: 'Lazer' },
      {
        estabelecimento: 'Academia Corpo em Forma',
        valor: 11_990,
        data: d(25),
        meio: ids.pix,
        categoria: 'Saúde',
        responsavel: ids.ana,
      },
    );
  }
  // Gastos da Ana só nos três últimos meses: o "a receber" fica num valor plausível.
  return delta < -2 ? lista.filter((l) => l.responsavel !== ids.ana) : lista;
}

async function povoarLancamentos(api: Api, ids: Ids, h: Hoje): Promise<number> {
  const inicio = competencia(h, MESES[0] ?? 0).texto;
  const fixos = [
    {
      descricao: 'Salário',
      tipo: 'RECEITA',
      valorPadrao: 650_000,
      diaMes: 5,
      meio: ids.conta,
      categoria: 'Salário',
    },
    {
      descricao: 'Aluguel',
      tipo: 'DESPESA',
      valorPadrao: 180_000,
      diaMes: 5,
      meio: ids.conta,
      categoria: 'Moradia',
    },
    {
      descricao: 'Aporte na reserva',
      tipo: 'APORTE_RESERVA',
      valorPadrao: 50_000,
      diaMes: 6,
      meio: ids.conta,
      categoria: 'Reserva',
    },
    {
      descricao: 'Internet fibra',
      tipo: 'DESPESA',
      valorPadrao: 11_990,
      diaMes: 10,
      meio: ids.nubank,
      categoria: 'Contas da casa',
    },
    {
      descricao: 'Streaming de vídeo',
      tipo: 'DESPESA',
      valorPadrao: 5_590,
      diaMes: 12,
      meio: ids.nubank,
      categoria: 'Assinaturas',
    },
    {
      descricao: 'Plano de saúde do Pai',
      tipo: 'DESPESA',
      valorPadrao: 42_000,
      diaMes: 2,
      meio: ids.conta,
      categoria: 'Saúde',
      responsavel: ids.pai,
    },
  ] as const;
  const { itens: existentes } = await api.get<{ itens: { descricao: string }[] }>('/recorrencias');
  for (const f of fixos) {
    if (existentes.some((e) => e.descricao === f.descricao)) continue;
    await api.enviar(
      'POST',
      '/recorrencias',
      corpoDaRecorrencia({
        descricao: f.descricao,
        tipo: f.tipo,
        valorPadrao: f.valorPadrao,
        valorVariavel: f.descricao === 'Internet fibra',
        diaMes: f.diaMes,
        meio: f.meio,
        categoria: f.categoria ? (ids.cat[f.categoria] ?? null) : null,
        responsavel: 'responsavel' in f ? f.responsavel : ids.eu,
        inicioCompetencia: inicio,
      }),
    );
  }
  for (const delta of MESES) {
    await api.enviar('POST', '/recorrencias/geracao', { competencia: competencia(h, delta).texto });
  }

  // Compra parcelada em 10x, feita há dois meses.
  await api.enviar('POST', '/parcelamentos', {
    estabelecimento: 'Geladeira Frost Free',
    valorParcela: 34_990,
    totalParcelas: 10,
    dataCompra: data(h, -2, 17),
    meioPagamentoId: ids.nubank,
    responsavelId: ids.eu,
    categoriaId: ids.cat.Compras,
  });
  await api.enviar('POST', '/parcelamentos', {
    estabelecimento: 'Notebook',
    valorParcela: 41_650,
    totalParcelas: 6,
    dataCompra: data(h, -3, 10),
    meioPagamentoId: ids.nubank,
    responsavelId: ids.eu,
    categoriaId: ids.cat.Compras,
  });
  await api.enviar('POST', '/parcelamentos', {
    estabelecimento: 'Pneus do carro',
    valorParcela: 23_990,
    totalParcelas: 4,
    dataCompra: data(h, -1, 22),
    meioPagamentoId: ids.nubank,
    responsavelId: ids.pai,
    categoriaId: ids.cat.Transporte,
  });

  const fatores: Record<number, number> = { [-2]: 0.92, [-1]: 1.08, 0: 1 };
  for (const delta of MESES) {
    const f = fatores[delta] ?? 0.85 + ((-delta * 7) % 25) / 100;
    for (const l of variaveis(h, delta, ids, f)) await lancar(api, ids, l);
  }

  // Receita extra, despesa paga com a reserva e um aporte extra.
  await lancar(api, ids, {
    estabelecimento: 'Freela de design',
    valor: 120_000,
    data: data(h, -1, 16),
    meio: ids.pix,
    categoria: 'Salário',
    tipo: 'RECEITA',
  });
  await lancar(api, ids, {
    estabelecimento: 'Oficina mecânica',
    valor: 145_000,
    data: data(h, -1, 21),
    meio: ids.pix,
    categoria: 'Transporte',
    pagoComReserva: true,
  });
  await lancar(api, ids, {
    estabelecimento: 'Aporte extra (13º)',
    valor: 80_000,
    data: data(h, 0, 2),
    meio: ids.conta,
    categoria: 'Reserva',
    tipo: 'APORTE_RESERVA',
  });

  // Meta da reserva: 10% da receita; acerto parcial da Ana.
  await api.enviar('PUT', '/reserva/meta', { tipo: 'PERCENTUAL', percentual: 10 });
  await api.enviar('POST', `/a-receber/${ids.ana}/acertos`, {
    valor: 20_000,
    data: data(h, 0, 1),
    sentido: 'RECEBIDO',
    observacao: 'Pix da Ana',
  });

  // Mês atual no Itaú: três compras; a fatura (PDF sintético) traz uma divergente e uma só na fatura.
  const compras = [
    {
      estabelecimento: 'Supermercado Comper',
      valor: 31_245,
      dia: 2,
      cat: 'Mercado',
      pdf: 'SUPERMERCADO COMPER',
      valorPdf: '312,45',
    },
    {
      estabelecimento: 'Posto Ipiranga',
      valor: 22_000,
      dia: 4,
      cat: 'Transporte',
      pdf: 'POSTO IPIRANGA',
      valorPdf: '220,00',
    },
    { estabelecimento: 'Cinemark', valor: 8_600, dia: 7, cat: 'Lazer', pdf: 'CINEMARK', valorPdf: '88,00' },
  ];
  for (const c of compras) {
    await lancar(api, ids, {
      estabelecimento: c.estabelecimento,
      valor: c.valor,
      data: data(h, 0, c.dia),
      meio: ids.itau,
      categoria: c.cat,
    });
  }
  const linhas = [
    ...compras.map((c) => `${ddmm(data(h, 0, c.dia))} ${c.pdf} ${c.valorPdf}`),
    `${ddmm(data(h, 0, 9))} IFOOD RESTAURANTE 64,90`,
    `${ddmm(data(h, 0, 1))} SALDO ANTERIOR 1.250,00`,
    `${ddmm(data(h, 0, 1))} PAGAMENTO RECEBIDO -1.250,00`,
  ];
  const pdf = Buffer.from(gerarPdfSintetico({ paginas: [linhasDeFatura(linhas, '685,35')] }));
  const r = await api.request.post('/api/v1/faturas/importar', {
    headers: api.cabecalhos,
    multipart: {
      arquivo: { name: 'fatura.pdf', mimeType: 'application/pdf', buffer: pdf },
      meioPagamentoId: String(ids.itau),
      competencia: competencia(h, 0).texto,
      substituir: 'true',
    },
  });
  if (!r.ok()) throw new Error(`importar fatura: ${r.status()} ${await r.text()}`);
  return ((await r.json()) as { fatura: { id: number } }).fatura.id;
}

async function preferencias(api: Api, modoOrcamento: boolean): Promise<void> {
  const atual = await api.get<Record<string, unknown>>('/preferencias');
  await api.enviar('PUT', '/preferencias', {
    toleranciaDias: atual.toleranciaDias,
    fuso: atual.fuso,
    incluirTerceirosNoSaldo: atual.incluirTerceirosNoSaldo,
    usarLlm: false,
    modoOrcamento,
    pctNecessidades: 50,
    pctDesejos: 30,
    pctPoupanca: 20,
  });
}

/** Outros usuários fictícios (domínio reservado example.com) para a tela de administração. */
async function povoarUsuarios(api: Api, page: Page): Promise<void> {
  const { itens } = await api.get<{ itens: { email: string }[] }>('/admin/usuarios');
  const pessoas = [
    { nome: 'Ana Exemplo', email: 'ana@example.com', bloquear: false },
    { nome: 'Bruno Exemplo', email: 'bruno@example.com', bloquear: true },
  ];
  for (const p of pessoas) {
    if (itens.some((u) => u.email === p.email)) continue;
    const { link } = await api.enviar<{ link: string }>('POST', '/admin/convites', {
      email: p.email,
      papel: 'USER',
      validadeDias: 7,
    });
    const token = link.split('/').pop() ?? '';
    const r = await page.request.post(`/api/v1/convites/${token}/aceitar`, {
      data: { nome: p.nome, senha: `Exemplo-${crypto.randomUUID()}` },
    });
    if (!r.ok()) throw new Error(`aceitar convite: ${r.status()} ${await r.text()}`);
  }
  // Um convite pendente.
  await api.enviar('POST', '/admin/convites', { email: 'carla@example.com', papel: 'USER', validadeDias: 7 });
  const { itens: usuarios } = await api.get<{ itens: { id: string; email: string; status?: string }[] }>(
    '/admin/usuarios',
  );
  const bruno = usuarios.find((u) => u.email === 'bruno@example.com');
  if (bruno) await api.enviar('POST', `/admin/usuarios/${bruno.id}/bloquear`, {});
}

// ---------------------------------------------------------------- captura

/** Espera a tela assentar: rede ociosa, fontes, nada carregando, nenhum aviso passageiro. */
async function assentar(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.animate-pulse')).toHaveCount(0);
  await expect(page.getByText(/Algo deu errado|Não foi possível/)).toHaveCount(0);
  await page.waitForTimeout(300);
}

/** Elementos de `main` que passam da largura e não estão dentro de um contêiner com rolagem própria. */
async function elementosQueEstouram(page: Page, max: number): Promise<string[]> {
  return page.evaluate((limite) => {
    const dentroDeRolagem = (e: Element) => {
      for (let p = e.parentElement; p && p.tagName !== 'BODY'; p = p.parentElement) {
        if (getComputedStyle(p).overflowX !== 'visible') return true;
      }
      return false;
    };
    return [...document.querySelectorAll('body *')]
      .filter((e) => e.getBoundingClientRect().right > limite + 1 && !dentroDeRolagem(e))
      .slice(0, 6)
      .map(
        (e) =>
          `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 50)} (${Math.round(e.getBoundingClientRect().width)} px)`,
      );
  }, max);
}

async function capturar(page: Page, nome: string, inteira = false): Promise<void> {
  await assentar(page);
  // T2-O5 CA-G01: com dados de 12 meses, nenhuma tela pode fazer a página deslizar para o lado.
  const largura = await page.evaluate(() => document.documentElement.scrollWidth);
  const visivel = page.viewportSize()?.width ?? largura;
  const culpados = largura > visivel ? await elementosQueEstouram(page, visivel) : [];
  expect(
    largura,
    `${nome}: a página tem ${largura} px e a tela ${visivel} px; estouram: ${culpados.join(' | ')}`,
  ).toBeLessThanOrEqual(visivel);
  await page.screenshot({
    path: join(DESTINO, nome),
    fullPage: inteira,
    animations: 'disabled',
    caret: 'hide',
  });
}

async function abrir(page: Page, caminho: string, titulo?: RegExp | string): Promise<void> {
  await page.goto(caminho);
  if (titulo) await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
  await assentar(page);
}

test('capturas de tela do README', async ({ page }) => {
  mkdirSync(DESTINO, { recursive: true });
  const { email, senha } = credenciais();
  const h = hojeNoFuso();

  // Deslogado.
  await page.goto('/entrar');
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
  await capturar(page, 'entrar.png', false);

  const api = await abrirApi(page, email, senha);
  const ids = await povoarCadastros(api);
  const faturaId = await povoarLancamentos(api, ids, h);
  await preferencias(api, true);
  await povoarUsuarios(api, page);
  await page.context().clearCookies();

  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);

  await abrir(page, '/mes');
  await expect(page.getByText(/você (ainda pode gastar|passou do orçamento em)/)).toBeVisible();
  await capturar(page, 'mes.png');

  await page.emulateMedia({ colorScheme: 'dark' });
  await abrir(page, '/mes');
  await capturar(page, 'mes-escuro.png');
  await page.emulateMedia({ colorScheme: 'light' });

  await preferencias(api, false);
  await abrir(page, '/mes');
  await capturar(page, 'mes-simples.png');
  await preferencias(api, true);

  // Lançamento rápido aberto e preenchido (não é salvo).
  await abrir(page, '/mes');
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await nav.getByRole('button', { name: 'Novo lançamento' }).click();
  await expect(page.getByLabel('Valor')).toBeFocused();
  for (const tecla of ['4', '7', 'Vírgula', '9', '0']) {
    await page.getByRole('button', { name: tecla, exact: true }).click();
  }
  await page.getByLabel('Estabelecimento').fill('Hortifruti Boa Safra');
  await page.getByLabel('Meio', { exact: true }).selectOption({ label: 'Pix' });
  await page.getByLabel('Categoria').selectOption({ label: 'Mercado' });
  await page.getByLabel('Estabelecimento').blur();
  // A folha rola ao preencher: volta ao topo para o valor aparecer.
  await page.getByRole('dialog').evaluate((d) => {
    for (const el of [d, ...d.querySelectorAll('*')]) el.scrollTop = 0;
  });
  await capturar(page, 'lancamento-rapido.png', false);
  await page.getByRole('button', { name: 'Fechar' }).first().click();

  await abrir(page, '/lancamentos', 'Lançamentos');
  await capturar(page, 'lancamentos.png', false);

  await abrir(page, `/faturas/${faturaId}`);
  await expect(page.getByRole('button', { name: /^Conferido \d/ })).toBeVisible();
  await capturar(page, 'fatura-conferencia.png');

  await abrir(page, `/mais/a-receber/${ids.ana}`);
  await capturar(page, 'a-receber.png');

  await abrir(page, '/mais/reserva');
  await expect(page.getByText('Saldo da reserva')).toBeVisible();
  await capturar(page, 'reserva.png');

  await abrir(page, '/mais/anual');
  await expect(page.getByRole('table', { name: /^Relatório anual \d{4}$/ })).toBeVisible();
  await capturar(page, 'anual.png');

  await fixosEParcelas(page);

  await abrir(page, '/mais/configuracoes');
  await expect(page.getByText('(Esta sessão)')).toBeVisible();
  await page.locator('#titulo-sessoes').evaluate((el) => {
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 24);
  });
  await capturar(page, 'configuracoes.png');

  await abrir(page, '/mais/admin/usuarios');
  await capturar(page, 'admin-usuarios.png');

  await abrir(page, '/mais');
  await capturar(page, 'mais.png');

  await abrir(page, '/faturas');
  await capturar(page, 'faturas.png');

  await abrir(page, '/mais/cadastros');
  await capturar(page, 'cadastros.png');
});

/** Tira a barra inferior fixa (numa captura de página inteira ela cairia no meio). */
async function esconderBarra(page: Page): Promise<void> {
  await page.addStyleTag({ content: 'nav[aria-label="Navegação principal"] { display: none !important; }' });
}

/** Fixos em cima e Parcelas embaixo, numa imagem só. */
async function fixosEParcelas(page: Page): Promise<void> {
  const tirar = async (caminho: string) => {
    await abrir(page, caminho);
    await esconderBarra(page);
    const png = await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' });
    return png.toString('base64');
  };
  const fixos = await tirar('/mais/fixos');
  const parcelas = await tirar('/mais/parcelas');
  const pagina = await page.context().newPage();
  await pagina.setViewportSize({ width: 390, height: 844 });
  await pagina.setContent(
    `<body style="margin:0;background:#cbd5e1;display:flex;flex-direction:column;gap:6px;width:390px">
      <img style="width:390px;display:block" src="data:image/png;base64,${fixos}">
      <img style="width:390px;display:block" src="data:image/png;base64,${parcelas}">
    </body>`,
  );
  await pagina.waitForLoadState('load');
  await pagina.locator('body').screenshot({ path: join(DESTINO, 'fixos-parcelas.png') });
  await pagina.close();
}
