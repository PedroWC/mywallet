import { expect, type Page, test } from '@playwright/test';
import { credenciais, entrar } from './apoio';

// T2-O5 UX-01 (CA-G01, CA-G02): em 390 px nenhuma tela faz a página inteira deslizar para o lado.
// A rolagem horizontal só pode existir dentro do embrulho de uma tabela larga.

const LARGURA = 390;

async function larguraDoDocumento(page: Page): Promise<number> {
  return page.evaluate(() => document.documentElement.scrollWidth);
}

async function irParaMais(page: Page, destino: string): Promise<void> {
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await nav.getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('link', { name: destino, exact: true }).click();
}

/** Um aporte de R$ 12,34 (mesmo caminho de reserva-e-anual.spec.ts) para as telas de relatório terem corpo. */
async function criarAporte(page: Page, teclas: string[]): Promise<void> {
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await nav.getByRole('button', { name: 'Novo lançamento' }).click();
  await page.getByRole('radio', { name: 'Reserva', exact: true }).check({ force: true });
  for (const tecla of teclas) {
    await page.getByRole('button', { name: tecla, exact: true }).click();
  }
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lançamento salvo.' })).toBeVisible();
}

const ROTAS: Record<string, RegExp> = {
  'Relatório anual': /\/mais\/anual$/,
  Reserva: /\/mais\/reserva$/,
  Parcelas: /\/mais\/parcelas$/,
  Fixos: /\/mais\/fixos$/,
  Cadastros: /\/mais\/cadastros$/,
  Configurações: /\/mais\/configuracoes$/,
};

test.use({ timezoneId: 'America/Campo_Grande' });

test('T2-O5 CA-G01: nenhuma rota principal estoura a largura da tela', async ({ page }) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);
  await criarAporte(page, ['7', 'Vírgula', '3', '1']);
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });

  const medidas: Record<string, number> = {};
  const medir = async (rotulo: string) => {
    await page.waitForLoadState('networkidle');
    medidas[rotulo] = await larguraDoDocumento(page);
  };

  await medir('Mês');
  await nav.getByRole('link', { name: 'Lançamentos' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Lançamentos' })).toBeVisible();
  await expect(page.getByRole('searchbox')).toBeVisible();
  await medir('Lançamentos');
  await nav.getByRole('link', { name: 'Faturas' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Faturas' })).toBeVisible();
  await medir('Faturas');
  await nav.getByRole('link', { name: 'Mais' }).click();
  await medir('Mais');
  for (const destino of ['Relatório anual', 'Reserva', 'Parcelas', 'Fixos', 'Cadastros', 'Configurações']) {
    await irParaMais(page, destino);
    await expect(page).toHaveURL(ROTAS[destino] as RegExp);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await medir(destino);
  }

  const estourados = Object.entries(medidas).filter(([, w]) => w > LARGURA);
  expect(estourados, `telas mais largas que ${LARGURA} px: ${JSON.stringify(estourados)}`).toEqual([]);
});

test('T2-O5 CA-G02: a tabela do relatório anual rola dentro do próprio embrulho', async ({ page }) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);
  await criarAporte(page, ['2', 'Vírgula', '5', '0']);
  await irParaMais(page, 'Relatório anual');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.getByRole('button', { name: 'Ver em tabela' }).first().click();
  const regiao = page
    .getByRole('table', { name: /^Relatório anual \d{4}$/ })
    .locator('xpath=ancestor::section[1]');
  await expect(regiao).toBeVisible();
  const medidas = await regiao.evaluate((el) => ({ conteudo: el.scrollWidth, visivel: el.clientWidth }));
  expect(medidas.conteudo).toBeGreaterThan(medidas.visivel);
  expect(await larguraDoDocumento(page)).toBeLessThanOrEqual(LARGURA);
});
