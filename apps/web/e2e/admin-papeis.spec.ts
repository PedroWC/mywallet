import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

// T2-O8 (D1, D3): administração por papel e métricas, em 390×844.
const API = '/api/v1';
const SENHA = 'uma-senha-bem-grande';

async function cabecalhoDoAdmin(request: APIRequestContext) {
  const { email, senha } = credenciais();
  const login = await request.post(`${API}/auth/login`, { data: { email, senha } });
  return { Authorization: `Bearer ${(await login.json()).accessToken}` };
}

/** Convida pela API e aceita o convite pela tela. */
async function aceitarConvite(page: Page, request: APIRequestContext, papel: string, nome: string) {
  const email = `${papel.toLowerCase()}-${crypto.randomUUID().slice(0, 8)}@exemplo.dev`;
  const r = await request.post(`${API}/admin/convites`, {
    headers: await cabecalhoDoAdmin(request),
    data: { email, papel, validadeDias: 7 },
  });
  expect(r.status()).toBe(201);
  await page.goto(new URL((await r.json()).link).pathname);
  await page.getByLabel('Nome').fill(nome);
  await page.getByLabel('Senha', { exact: true }).fill(SENHA);
  await page.getByLabel('Confirme a senha').fill(SENHA);
  await page.getByRole('button', { name: 'Criar conta' }).click();
  await expect(page).toHaveURL(/\/mes$/);
  // Conta de convite aceita os termos na primeira entrada.
  await page.getByRole('button', { name: 'Aceitar e continuar' }).click();
  await expect(page.getByRole('navigation', { name: 'Navegação principal' })).toBeVisible();
  return email;
}

async function abrirAdmin(page: Page) {
  await page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Mais' })
    .click();
  await page.getByRole('link', { name: 'Admin', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible();
}

const cabeEm = (page: Page, largura: number) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(largura);

test('T2-O8 CA-P07: o SUPORTE atende uma conta comum, não alcança a administrativa nem o resto', async ({
  page,
  request,
  browser,
}) => {
  const outro = await browser.newContext();
  const comum = await aceitarConvite(await outro.newPage(), request, 'USER', 'Cliente Comum');
  await outro.close();
  await aceitarConvite(page, request, 'SUPORTE', 'Sara Suporte');

  await abrirAdmin(page);
  const areas = page.getByRole('main').locator('a[href^="/mais/admin/"]');
  await expect(areas).toHaveText(['Usuários', 'Cobrança']);
  await verificarAcessibilidade(page);

  await page.getByRole('link', { name: 'Usuários', exact: true }).click();
  const linhaComum = page.getByRole('listitem').filter({ hasText: comum });
  await expect(linhaComum).toBeVisible();
  const { email: admin } = credenciais();
  const linhaAdmin = page.getByRole('listitem').filter({ hasText: admin });
  await expect(linhaAdmin.getByRole('button')).toHaveCount(0);
  await linhaComum.getByRole('button', { name: 'Ações de Cliente Comum' }).click();
  await verificarAcessibilidade(page);
  await linhaComum.getByRole('button', { name: 'Enviar redefinição de senha' }).click();
  await expect(page.getByText(`E-mail enviado para ${comum}`)).toBeVisible();
  await expect(page.getByText('/redefinir-senha/')).toHaveCount(0);
  await cabeEm(page, 390);

  // Endereço direto: a sessão volta pelo cookie, e a página recusa com saída.
  await page.goto('/mais/admin/metricas');
  await expect(page.getByRole('heading', { level: 1, name: 'Acesso negado' })).toBeVisible();
  await verificarAcessibilidade(page);
  await page.getByRole('link', { name: 'Voltar para o Mais' }).click();
  await expect(page).toHaveURL(/\/mais$/);
});

test('T2-O8 CA-P07: o ADMIN muda o papel de uma conta pela tela', async ({ page, request, browser }) => {
  const outro = await browser.newContext();
  const email = await aceitarConvite(await outro.newPage(), request, 'USER', 'Fábio Financeiro');
  await outro.close();
  const { email: admin, senha } = credenciais();
  await entrar(page, admin, senha);
  await abrirAdmin(page);
  await page.getByRole('link', { name: 'Usuários', exact: true }).click();
  const linha = page.getByRole('listitem').filter({ hasText: email });
  await linha.getByRole('button', { name: 'Ações de Fábio Financeiro' }).click();
  await linha.getByRole('button', { name: 'Alterar papel' }).click();
  await expect(linha.getByRole('radio', { name: /^Usuário/ })).toBeFocused();
  await verificarAcessibilidade(page);
  await linha.getByRole('radio', { name: /^Financeiro/ }).check();
  await linha.getByRole('button', { name: 'Salvar papel' }).click();
  await expect(linha.getByText('Fábio Financeiro · Financeiro · Ativo')).toBeVisible();
  await expect(linha.getByRole('button', { name: 'Ações de Fábio Financeiro' })).toBeFocused();
});

test('T2-O8 CA-M08: as métricas abrem pelo menu, são acessíveis e cabem em 360 px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await abrirAdmin(page);
  await page.getByRole('link', { name: 'Métricas', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Métricas' })).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(5);
  await page.getByText('Como cada número é contado').click();
  await expect(page.getByText(/Testes grátis que terminaram no mês/)).toBeVisible();
  await verificarAcessibilidade(page);
  await cabeEm(page, 360);
});
