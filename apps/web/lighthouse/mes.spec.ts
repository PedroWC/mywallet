import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { chromium, expect, test } from '@playwright/test';
import { credenciais, entrar } from '../e2e/apoio';

/** A mesma versão que o `@lhci/cli` da CI usa. */
const LIGHTHOUSE = 'lighthouse@12.1.0';
const EXECUCOES = 3;
/** Mesmo limite do Lighthouse CI. */
const NOTA_MINIMA = 0.9;
const LANCAMENTOS = 30;

type Relatorio = {
  finalDisplayedUrl: string;
  categories: Record<'performance' | 'accessibility', { score: number }>;
  audits: Record<string, { numericValue?: number }>;
};

const mediana = (valores: number[]) =>
  valores.sort((a, b) => a - b)[Math.floor(valores.length / 2)] as number;

test('RNF-14: a tela do mês, com sessão, abre rápido no celular', async () => {
  const base = process.env.E2E_BASE_URL as string;
  const { email, senha } = credenciais();
  const pasta = await mkdtemp(join(tmpdir(), 'extrato-lighthouse-'));
  // O Lighthouse abre a aba no contexto padrão do navegador; só o contexto persistente divide os cookies com ele.
  const perfil = join(pasta, 'perfil');
  const contexto = await chromium.launchPersistentContext(perfil, {
    baseURL: base,
    args: ['--remote-debugging-port=0'],
  });
  try {
    const page = contexto.pages()[0] ?? (await contexto.newPage());
    const login = await page.request.post('/api/v1/auth/login', { data: { email, senha } });
    expect(login.ok()).toBe(true);
    const headers = {
      Authorization: `Bearer ${((await login.json()) as { accessToken: string }).accessToken}`,
    };
    const ler = async <T>(caminho: string) =>
      (await (await page.request.get(`/api/v1${caminho}`, { headers })).json()) as T;
    const { hoje, responsavelId } = await ler<{ hoje: string; responsavelId: number }>(
      '/lancamentos/padroes',
    );
    const meios = await ler<{ itens: { id: number; tipo: string }[] }>('/meios-pagamento');
    for (let i = 0; i < LANCAMENTOS; i++) {
      const r = await page.request.post('/api/v1/lancamentos', {
        headers,
        data: {
          valor: 1000 + i,
          estabelecimento: `Loja ${i}`,
          data: hoje,
          meioPagamentoId: meios.itens.find((m) => m.tipo === 'DEBITO')?.id,
          responsavelId,
        },
      });
      expect(r.status()).toBe(201);
    }

    await page.context().clearCookies();
    await entrar(page, email, senha);
    await expect(page.getByText('Para onde foi')).toBeVisible();
    await page.goto('about:blank');

    // Porta livre escolhida pelo Chromium: uma fixa poderia ser a de outro navegador aberto.
    const porta = (await readFile(join(perfil, 'DevToolsActivePort'), 'utf8')).split('\n')[0];
    const relatorios: Relatorio[] = [];
    for (let i = 0; i < EXECUCOES; i++) {
      const saida = join(pasta, `${i}.json`);
      // Pacote baixado na hora: recebe só PATH e HOME, nunca o `.env` local.
      // O Lighthouse limpa cache e service worker a cada execução, mas mantém os cookies: é a primeira visita logada.
      await promisify(execFile)(
        'bun',
        [
          'x',
          LIGHTHOUSE,
          `${base}/mes`,
          `--port=${porta}`,
          '--only-categories=performance,accessibility',
          '--output=json',
          `--output-path=${saida}`,
          '--quiet',
        ],
        { env: { PATH: process.env.PATH, HOME: process.env.HOME } },
      );
      relatorios.push(JSON.parse(await readFile(saida, 'utf8')) as Relatorio);
    }
    // Se a sessão caísse, a medida seria da tela de login, em silêncio.
    expect(relatorios.map((r) => r.finalDisplayedUrl)).toEqual(relatorios.map(() => `${base}/mes`));

    const nota = (c: 'performance' | 'accessibility') =>
      mediana(relatorios.map((r) => r.categories[c].score));
    const medida = (a: string) => mediana(relatorios.map((r) => r.audits[a]?.numericValue ?? Number.NaN));
    console.log(
      `performance=${nota('performance')} acessibilidade=${nota('accessibility')} ` +
        `FCP=${Math.round(medida('first-contentful-paint'))} ms LCP=${Math.round(medida('largest-contentful-paint'))} ms ` +
        `TBT=${Math.round(medida('total-blocking-time'))} ms CLS=${medida('cumulative-layout-shift').toFixed(3)}`,
    );
    // O LCP (meta de 2,5 s) é informativo: perto do limite, o ruído da máquina reprovaria a CI.
    expect(nota('performance')).toBeGreaterThanOrEqual(NOTA_MINIMA);
    expect(nota('accessibility')).toBeGreaterThanOrEqual(NOTA_MINIMA);
  } finally {
    await contexto.close();
    await rm(pasta, { recursive: true, force: true });
  }
});
