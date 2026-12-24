import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

// T2-O6 CA-W01: o caminho público de cadastro em 390×844, com o SMTP e o verificador falsos de scripts/e2e.ts.
const API = '/api/v1';
const SENHA = 'uma-senha-bem-grande';

/** O script do hCaptcha vem de fora: aqui um substituto resolve o desafio na hora. */
async function hcaptchaFalso(page: Page): Promise<void> {
  await page.route('https://js.hcaptcha.com/**', (rota) =>
    rota.fulfill({
      contentType: 'text/javascript',
      body: `window.hcaptcha = {
        render: (el, o) => { el.textContent = 'Verificação concluída'; o.callback('captcha-ok'); return 'w'; },
        reset: () => {}, remove: () => {} };`,
    }),
  );
}

async function comoAdmin(request: APIRequestContext) {
  const { email, senha } = credenciais();
  const login = await request.post(`${API}/auth/login`, { data: { email, senha } });
  const headers = { Authorization: `Bearer ${(await login.json()).accessToken}` };
  const planos = (await (await request.get(`${API}/admin/planos`, { headers })).json()).itens as {
    id: string;
    codigo: string;
    nome: string;
    limites: object;
  }[];
  return {
    async tornarPadrao(codigo: string) {
      const p = planos.find((x) => x.codigo === codigo);
      const r = await request.put(`${API}/admin/planos/${p?.id}`, {
        headers,
        data: { nome: p?.nome, ativo: true, padrao: true, limites: p?.limites, motivo: 'e2e' },
      });
      expect(r.status()).toBe(200);
    },
    async modo(modo: string) {
      const r = await request.put(`${API}/admin/cadastro`, { headers, data: { modo, limiteUsuarios: null } });
      expect(r.status()).toBe(200);
    },
  };
}

async function linkDoEmail(request: APIRequestContext, para: string): Promise<string> {
  const caixa = `${process.env.E2E_CAIXA_DE_EMAIL}/${encodeURIComponent(para)}`;
  let link = '';
  await expect
    .poll(async () => {
      link = /\/confirmar-cadastro\/[\w-]{43}/.exec(await (await request.get(caixa)).text())?.[0] ?? '';
      return link;
    })
    .not.toBe('');
  return link;
}

const larguraCabe = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

test.afterAll(async ({ playwright, baseURL }) => {
  const request = await playwright.request.newContext(baseURL ? { baseURL } : {});
  const admin = await comoAdmin(request);
  await admin.modo('FECHADO');
  await admin.tornarPadrao('FUNDADOR');
  await request.dispose();
});

test('T2-O6 CA-W01: pedir o cadastro, confirmar pelo e-mail e entrar com o plano gratuito', async ({
  page,
  request,
}) => {
  const admin = await comoAdmin(request);
  await admin.tornarPadrao('GRATUITO');
  await admin.modo('ABERTO');
  await hcaptchaFalso(page);
  await page.goto('/entrar');
  await page.getByRole('link', { name: 'Criar conta' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Criar conta' })).toBeVisible();
  await expect(page.getByText('Verificação concluída')).toBeVisible();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByLabel('E-mail')).toBeFocused();
  await verificarAcessibilidade(page);
  await larguraCabe(page);

  const email = `novo-${crypto.randomUUID().slice(0, 8)}@exemplo.dev`;
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page.getByText('você vai receber um link')).toBeVisible();

  await page.goto(await linkDoEmail(request, email));
  await expect(page.getByText(email)).toBeVisible();
  await verificarAcessibilidade(page);
  await larguraCabe(page);
  await page.getByLabel('Nome').fill('Pessoa Nova');
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByLabel('Confirme a senha').fill(SENHA);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/mes$/);

  await page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Mais' })
    .click();
  await page.getByRole('link', { name: 'Meu plano', exact: true }).click();
  await expect(page.getByText('Gratuito').first()).toBeVisible();
});

test('T2-O6 CA-W01: entrar na lista de espera e ser liberado pelo admin', async ({
  page,
  request,
  browser,
}) => {
  await (await comoAdmin(request)).modo('LISTA_DE_ESPERA');
  await hcaptchaFalso(page);
  await page.goto('/cadastro');
  await expect(page.getByRole('heading', { level: 1, name: 'Lista de espera' })).toBeVisible();
  await verificarAcessibilidade(page);
  const email = `espera-${crypto.randomUUID().slice(0, 8)}@exemplo.dev`;
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('checkbox').check();
  await expect(page.getByText('Verificação concluída')).toBeVisible();
  await page.getByRole('button', { name: 'Entrar na lista' }).click();
  await expect(page.getByLabel('E-mail')).toHaveCount(0);

  const contexto = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const telaAdmin = await contexto.newPage();
  const { email: emailAdmin, senha } = credenciais();
  await entrar(telaAdmin, emailAdmin, senha);
  await telaAdmin
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Mais' })
    .click();
  await telaAdmin.getByRole('link', { name: 'Admin', exact: true }).click();
  await telaAdmin.getByRole('link', { name: 'Cadastro', exact: true }).click();
  await telaAdmin.getByRole('checkbox', { name: new RegExp(email) }).check();
  await telaAdmin.getByRole('button', { name: 'Liberar escolhidos' }).click();
  await expect(telaAdmin.getByText('1 convite criado.')).toBeVisible();
  await expect(telaAdmin.getByText(/\/convite\/[\w-]{43}/)).toBeVisible();
  await verificarAcessibilidade(telaAdmin);
  await larguraCabe(telaAdmin);
  await contexto.close();
});

test('T2-O6 CA-T02: com versão nova dos termos, o aceite ocupa o lugar do app e é acessível', async ({
  page,
}) => {
  await page.route('**/api/v1/auth/login', async (rota) => {
    const resposta = await rota.fetch();
    const sessao = await resposta.json();
    sessao.usuario.aceiteNecessario = true;
    await rota.fulfill({ response: resposta, json: sessao });
  });
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page.getByRole('heading', { name: 'Termos atualizados' })).toBeVisible();
  await verificarAcessibilidade(page);
  await larguraCabe(page);
});

test('T2-O6 CA-W01: fechado diz que não há cadastro, e os textos legais abrem sem sessão', async ({
  page,
  request,
}) => {
  await (await comoAdmin(request)).modo('FECHADO');
  await page.goto('/cadastro');
  await expect(page.getByText(/novos cadastros estão fechados/i)).toBeVisible();
  await verificarAcessibilidade(page);
  for (const [rota, titulo] of [
    ['/termos', 'Termos de uso do Extrato'],
    ['/privacidade', /Política de privacidade/],
  ] as const) {
    await page.goto(rota);
    await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
    await expect(page.getByText('{{')).toHaveCount(0);
    await verificarAcessibilidade(page);
    await larguraCabe(page);
  }
});
