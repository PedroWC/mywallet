import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

// T2-O7 CA-X01 a CA-X03: cobrança em 390×844, com o Mercado Pago falso de scripts/e2e.ts.
const API = '/api/v1';
const SENHA = 'uma-senha-bem-grande';

type Plano = { id: string; codigo: string; nome: string; limites: object };

async function comoAdmin(request: APIRequestContext) {
  const { email, senha } = credenciais();
  const login = await request.post(`${API}/auth/login`, { data: { email, senha } });
  const headers = { Authorization: `Bearer ${(await login.json()).accessToken}` };
  const planos = (await (await request.get(`${API}/admin/planos`, { headers })).json()).itens as Plano[];
  const plano = (codigo: string) => planos.find((p) => p.codigo === codigo) as Plano;
  return {
    async mudarPlano(codigo: string, dados: object) {
      const { id, nome, limites } = plano(codigo);
      const r = await request.put(`${API}/admin/planos/${id}`, {
        headers,
        data: { nome, limites, ativo: true, padrao: false, motivo: 'e2e', ...dados },
      });
      expect(r.status()).toBe(200);
    },
    async venda(vendaAtiva: boolean) {
      const data = { vendaAtiva, diasTeste: 14, planoTesteId: null, diasCarencia: 7 };
      const r = await request.put(`${API}/admin/cobranca`, { headers, data });
      expect(r.status()).toBeLessThan(300);
    },
    async pessoaNova(): Promise<string> {
      const email = `paga-${crypto.randomUUID().slice(0, 8)}@exemplo.dev`;
      const convite = await request.post(`${API}/admin/convites`, { headers, data: { email } });
      const token = ((await convite.json()).link as string).split('/').at(-1);
      const r = await request.post(`${API}/convites/${token}/aceitar`, {
        data: { nome: 'Pessoa Pagante', senha: SENHA },
      });
      expect(r.status()).toBe(201);
      return email;
    },
  };
}

const larguraCabe = (page: Page) =>
  expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

async function abrirMeuPlano(page: Page, email: string): Promise<void> {
  await entrar(page, email, SENHA);
  const aceitar = page.getByRole('button', { name: 'Aceitar e continuar' });
  const mais = page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Mais' });
  await expect(aceitar.or(mais).first()).toBeVisible();
  if (await aceitar.isVisible()) await aceitar.click();
  await mais.click();
  await page.getByRole('link', { name: 'Meu plano', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Meu plano' })).toBeVisible();
}

test.beforeAll(async ({ playwright, baseURL }) => {
  const request = await playwright.request.newContext(baseURL ? { baseURL } : {});
  const admin = await comoAdmin(request);
  await admin.mudarPlano('GRATUITO', { padrao: true });
  await admin.mudarPlano('PESSOAL', { precoMensalCentavos: 1990 });
  await request.dispose();
});

test.afterAll(async ({ playwright, baseURL }) => {
  const request = await playwright.request.newContext(baseURL ? { baseURL } : {});
  const admin = await comoAdmin(request);
  await admin.venda(false);
  await admin.mudarPlano('PESSOAL', { precoMensalCentavos: null });
  await admin.mudarPlano('FUNDADOR', { padrao: true });
  await request.dispose();
});

test('T2-O7 CA-X03: com a venda desligada ninguém vê preço nem botão de contratar', async ({
  page,
  request,
}) => {
  const admin = await comoAdmin(request);
  await admin.venda(false);
  await page.goto('/planos');
  await expect(page.getByText('não está disponível agora')).toBeVisible();
  await expect(page.getByText('R$')).toHaveCount(0);
  await verificarAcessibilidade(page);
  await page.goto('/entrar');
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver planos e preços' })).toHaveCount(0);
  await abrirMeuPlano(page, await admin.pessoaNova());
  await expect(page.getByText('Lançamentos no mês')).toBeVisible();
  await expect(page.getByText('R$')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Ir para o Mercado Pago' })).toHaveCount(0);
});

test('T2-O7 CA-X01: o admin liga a venda e cria um cupom pela tela de cobrança', async ({ page }) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await page
    .getByRole('navigation', { name: 'Navegação principal' })
    .getByRole('link', { name: 'Mais' })
    .click();
  await page.getByRole('link', { name: 'Admin', exact: true }).click();
  await page.getByRole('link', { name: 'Cobrança', exact: true }).click();
  const venda = page.getByRole('switch', { name: 'Venda de planos ligada' });
  await expect(venda).toBeVisible();
  if (!(await venda.isChecked())) await venda.click();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Cobrança atualizada.')).toBeVisible();
  const codigo = `E2E-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
  await page.getByLabel('Código').fill(codigo);
  await page.getByLabel('Dias a mais').fill('10');
  await page.getByRole('button', { name: 'Criar cupom' }).click();
  await expect(page.getByText(codigo)).toBeVisible();
  await verificarAcessibilidade(page);
  await larguraCabe(page);
});

test('T2-O7 CA-X02: contratar por Pix, voltar sem pagar, pagar e ver o plano valendo', async ({
  page,
  request,
}) => {
  const admin = await comoAdmin(request);
  await admin.venda(true);
  await page.goto('/entrar');
  await page.getByRole('link', { name: 'Ver planos e preços' }).click();
  await expect(page.getByRole('table', { name: 'Comparação entre os planos' })).toBeVisible();
  await expect(page.getByText(/19,90 por mês/)).toBeVisible();
  await expect(page.getByText('00.000.000/0001-00')).toBeVisible();
  await verificarAcessibilidade(page);
  await larguraCabe(page);

  await abrirMeuPlano(page, await admin.pessoaNova());
  await expect(page.getByRole('heading', { name: 'Assinar o Pessoal' })).toBeVisible();
  await verificarAcessibilidade(page);
  await larguraCabe(page);
  await page.getByRole('radio', { name: /Pix/ }).check();
  await page.getByRole('button', { name: 'Ir para o Mercado Pago' }).click();
  await expect(page.getByRole('heading', { name: 'Pagamento de teste' })).toBeVisible();

  await page.goto('/mais/plano?retorno=pagamento');
  await expect(page.getByText('Aguardando confirmação do pagamento')).toBeVisible();
  await verificarAcessibilidade(page);
  await larguraCabe(page);
  await page.getByRole('link', { name: 'Voltar ao Mercado Pago' }).click();
  await page.getByRole('button', { name: 'Pagar' }).click();

  await expect(page).toHaveURL(/\/mais\/plano\?retorno=pagamento$/);
  await expect(page.getByText('Pagamento confirmado.')).toBeVisible();
  await expect(page.getByText(/^Pago até \d{2}\/\d{2}\/\d{4}\.$/)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Cobranças' })).toBeVisible();
  await verificarAcessibilidade(page);
  await larguraCabe(page);
});

test('T2-O7 CA-H02: assinar no cartão, cancelar a renovação e desistir com devolução', async ({
  page,
  request,
}) => {
  const admin = await comoAdmin(request);
  await admin.venda(true);
  await abrirMeuPlano(page, await admin.pessoaNova());
  await page.getByLabel('E-mail que você usa no Mercado Pago').fill('pagador@exemplo.dev');
  await page.getByRole('button', { name: 'Ir para o Mercado Pago' }).click();
  await page.getByRole('button', { name: 'Pagar' }).click();
  await expect(page.getByText('Pagamento confirmado.')).toBeVisible();
  await expect(page.getByText('Renova sozinho no cartão.')).toBeVisible();
  await page.getByRole('button', { name: /Cancelar renovação/ }).click();
  await verificarAcessibilidade(page);
  await page.getByRole('button', { name: 'Cancelar renovação' }).click();
  await expect(page.getByText(/A renovação está cancelada/)).toBeVisible();
  await page.getByRole('button', { name: /Desistir e receber de volta/ }).click();
  await page.getByRole('button', { name: 'Desistir e receber de volta' }).click();
  await expect(page.getByRole('heading', { name: 'Assinar o Pessoal' })).toBeVisible();
  await expect(page.getByText('Gratuito').first()).toBeVisible();
});
