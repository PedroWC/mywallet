import { expect, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

// 9a / F1 (ADR-17): trilho lateral a partir de 1024 px, barra inferior abaixo.
// Cada teste define o próprio viewport, pois o projeto roda em 390x844.

test('CA-01: em 1280x800 aparece o trilho lateral e o botão Novo lançamento abre a folha', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);

  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await expect(nav).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Navegação principal' })).toHaveCount(1);
  await expect(nav.locator('xpath=ancestor::aside')).toHaveCount(1);
  const caixa = await nav.locator('xpath=ancestor::aside').boundingBox();
  expect(caixa?.x).toBe(0);
  expect(caixa?.height).toBe(800);

  await nav.getByRole('link', { name: 'Lançamentos' }).click();
  await expect(page).toHaveURL(/\/lancamentos/);
  await expect(nav.getByRole('link', { name: 'Lançamentos' })).toHaveAttribute('aria-current', 'page');

  await nav.getByRole('button', { name: 'Novo lançamento' }).click();
  await expect(page.getByLabel('Valor', { exact: true })).toBeFocused();
  await verificarAcessibilidade(page);
});

test('CA-02: em 390x844 aparece a barra inferior, sem trilho lateral', async ({ page }) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);

  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await expect(nav).toHaveCount(1);
  await expect(nav.locator('xpath=ancestor::aside')).toHaveCount(0);
  const caixa = await nav.boundingBox();
  expect(caixa?.y).toBeGreaterThan(600);
});

test('a navegação troca ao redimensionar a janela, sem recarregar', async ({ page }) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await expect(nav.locator('xpath=ancestor::aside')).toHaveCount(0);
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(nav.locator('xpath=ancestor::aside')).toHaveCount(1);
  await page.setViewportSize({ width: 1023, height: 800 });
  await expect(nav.locator('xpath=ancestor::aside')).toHaveCount(0);
});

test('9b CA-04/CA-05: em 1280x800 a lista vira tabela e a célula da descrição edita no lugar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });

  // Um lançamento próprio para editar (os specs compartilham usuário e mês).
  await nav.getByRole('button', { name: 'Novo lançamento' }).click();
  for (const tecla of ['1', '2', '3']) await page.getByRole('button', { name: tecla, exact: true }).click();
  await page.getByLabel('Estabelecimento').fill('Tabela Original');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lançamento salvo.' })).toBeVisible();

  await nav.getByRole('link', { name: 'Lançamentos' }).click();
  await page.getByLabel('Buscar').fill('Tabela Original');
  const tabela = page.getByRole('table');
  await expect(tabela).toBeVisible();
  await expect(tabela.getByRole('columnheader', { name: 'Categoria' })).toBeVisible();

  // CA-05: Esc cancela sem enviar.
  await tabela.getByRole('button', { name: /Editar descrição de Tabela Original/ }).click();
  await page.getByLabel('descrição de Tabela Original').fill('Descartado');
  await page.keyboard.press('Escape');
  await expect(tabela.getByRole('button', { name: /Editar descrição de Tabela Original/ })).toBeVisible();

  // CA-04: Enter salva.
  await tabela.getByRole('button', { name: /Editar descrição de Tabela Original/ }).click();
  await page.getByLabel('descrição de Tabela Original').fill('Tabela Editada');
  await page.keyboard.press('Enter');
  await expect(tabela.getByRole('button', { name: /Editar descrição de Tabela Editada/ })).toBeVisible();
  await verificarAcessibilidade(page);
});

test('9a F2: o Mês em duas colunas leva o dia do calendário aos lançamentos daquele dia', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);
  const calendario = page.getByRole('list', { name: 'Calendário' });
  await expect(calendario).toBeVisible();
  const link = calendario.getByRole('link').first();
  await link.click();
  await expect(page).toHaveURL(/\/lancamentos\?.*data=\d{4}-\d{2}-\d{2}/);
  await verificarAcessibilidade(page);
});
