import { expect, type Page, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

const GUARDADO = 'Guardado no aparelho. Será enviado quando a rede voltar.';
const ENVIO = '**/api/v1/lancamentos';
const ehPost = (m: string) => m === 'POST';

const unico = (base: string) => `${base} ${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
const nav = (page: Page) => page.getByRole('navigation', { name: 'Navegação principal' });

/** Abre e fecha a folha uma vez com internet: carrega o módulo lazy e grava a cópia local dos cadastros. */
async function prepararAparelho(page: Page): Promise<void> {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);
  await nav(page).getByRole('button', { name: 'Novo lançamento' }).click();
  await expect(page.getByLabel('Meio')).not.toHaveValue('');
  await page.getByRole('button', { name: 'Fechar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}

async function lancar(page: Page, estabelecimento: string): Promise<void> {
  await nav(page).getByRole('button', { name: 'Novo lançamento' }).click();
  await expect(page.getByLabel('Meio')).not.toHaveValue('');
  for (const tecla of ['3', '2', 'Vírgula', '5', '0']) {
    await page.getByRole('button', { name: tecla, exact: true }).click();
  }
  await page.getByLabel('Estabelecimento').fill(estabelecimento);
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
}

async function aparece(page: Page, estabelecimento: string) {
  await nav(page).getByRole('link', { name: 'Lançamentos' }).click();
  await page.getByLabel('Buscar').fill(estabelecimento);
  return page.getByRole('listitem').filter({ hasText: estabelecimento });
}

test('CA-01/CA-02: offline, lançar, voltar online e ver o lançamento uma única vez na lista', async ({
  page,
  context,
}) => {
  const nome = unico('Fila Offline');
  await prepararAparelho(page);

  await context.setOffline(true);
  await lancar(page, nome);
  await expect(page.getByRole('status').filter({ hasText: GUARDADO })).toBeVisible();
  const faixa = page.getByRole('status').filter({ hasText: '1 lançamento aguardando envio' });
  await expect(faixa).toBeVisible();
  await verificarAcessibilidade(page);

  await context.setOffline(false);
  await expect(faixa).toHaveCount(0, { timeout: 20_000 });
  await expect(await aparece(page, nome)).toHaveCount(1);
});

test('a fila sobrevive a recarregar a página online e volta a ser enviada', async ({ page, context }) => {
  const nome = unico('Fila Recarga');
  await prepararAparelho(page);
  // O envio falha enquanto a rota estiver bloqueada: o item continua guardado.
  await page.route(ENVIO, (rota) => (ehPost(rota.request().method()) ? rota.abort() : rota.continue()));

  await context.setOffline(true);
  await lancar(page, nome);
  await expect(page.getByRole('status').filter({ hasText: GUARDADO })).toBeVisible();
  await context.setOffline(false);

  await page.reload();
  await expect(page.getByRole('status').filter({ hasText: '1 lançamento aguardando envio' })).toBeVisible();

  await page.unroute(ENVIO);
  await expect(page.getByRole('status').filter({ hasText: 'aguardando envio' })).toHaveCount(0, {
    timeout: 30_000,
  });
  await expect(await aparece(page, nome)).toHaveCount(1);
});

test('CA-03: resposta perdida do POST não duplica o lançamento', async ({ page }) => {
  const nome = unico('Fila Resposta Perdida');
  await prepararAparelho(page);
  let primeira = true;
  await page.route(ENVIO, async (rota) => {
    if (!ehPost(rota.request().method())) return rota.continue();
    // O servidor processa e grava; a resposta nunca chega ao app.
    await rota.fetch();
    if (primeira) {
      primeira = false;
      return rota.abort();
    }
    return rota.continue();
  });

  await lancar(page, nome);
  await expect(page.getByRole('status').filter({ hasText: GUARDADO })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'aguardando envio' })).toHaveCount(0, {
    timeout: 30_000,
  });
  await expect(await aparece(page, nome)).toHaveCount(1);
});

test('CA-06: sessão expirada com item na fila; depois de entrar de novo o item é enviado', async ({
  page,
  context,
}) => {
  const nome = unico('Fila Sessao');
  const { email, senha } = credenciais();
  await prepararAparelho(page);
  await context.setOffline(true);
  await lancar(page, nome);
  await expect(page.getByRole('status').filter({ hasText: GUARDADO })).toBeVisible();

  // A volta da rede encontra a sessão expirada: envio e renovação recusados.
  const sessaoInvalida = {
    status: 401,
    contentType: 'application/problem+json',
    body: JSON.stringify({
      type: 'about:blank',
      title: 'SESSAO_INVALIDA',
      status: 401,
      code: 'SESSAO_INVALIDA',
      detail: 'Sessão expirada.',
      request_id: 'e2e',
    }),
  };
  await page.route(ENVIO, (rota) =>
    ehPost(rota.request().method()) ? rota.fulfill(sessaoInvalida) : rota.continue(),
  );
  await page.route('**/api/v1/auth/refresh', (rota) => rota.fulfill(sessaoInvalida));
  await context.setOffline(false);
  await expect(page).toHaveURL(/\/entrar/);

  await page.unroute(ENVIO);
  await page.unroute('**/api/v1/auth/refresh');
  // Entra pela própria tela de entrada (sem recarregar, que restauraria a sessão pelo cookie ainda válido).
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(/\/mes$/);
  await expect(page.getByRole('status').filter({ hasText: 'aguardando envio' })).toHaveCount(0, {
    timeout: 30_000,
  });
  await expect(await aparece(page, nome)).toHaveCount(1);
});

test('CA-11: sair com itens pendentes mostra a confirmação de perigo', async ({ page, context }) => {
  const nome = unico('Fila Sair');
  await prepararAparelho(page);
  await page.route(ENVIO, (rota) => (ehPost(rota.request().method()) ? rota.abort() : rota.continue()));
  await context.setOffline(true);
  await lancar(page, nome);
  await expect(page.getByRole('status').filter({ hasText: GUARDADO })).toBeVisible();
  await context.setOffline(false);

  await nav(page).getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('link', { name: 'Configurações' }).click();
  await page.getByRole('button', { name: 'Sair', exact: true }).click();
  await expect(page.getByText(/serão perdidos/)).toBeVisible();
  await verificarAcessibilidade(page);
  await page.getByRole('button', { name: 'Cancelar' }).click();
  await expect(page.getByText(/serão perdidos/)).toHaveCount(0);
});

test('a11y: faixa e item da fila sem violações graves', async ({ page, context }) => {
  const nome = unico('Fila A11y');
  await prepararAparelho(page);
  await page.route(ENVIO, (rota) => (ehPost(rota.request().method()) ? rota.abort() : rota.continue()));
  await context.setOffline(true);
  await lancar(page, nome);
  await expect(page.getByRole('status').filter({ hasText: GUARDADO })).toBeVisible();
  await context.setOffline(false);
  await nav(page).getByRole('link', { name: 'Lançamentos' }).click();
  await expect(page.getByRole('list', { name: 'Aguardando envio' })).toBeVisible();
  await verificarAcessibilidade(page);
});
