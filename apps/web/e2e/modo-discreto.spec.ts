import { expect, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

const VALOR_VISIVEL = /R\$\s?\d/;

test('T2-O1 CA-13, CA-14 (#4): o modo discreto esconde os valores do Mês, persiste ao recarregar e desliga', async ({
  page,
}) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.getByRole('button', { name: 'Ocultar valores' }).click();
  await expect(page.getByRole('button', { name: 'Mostrar valores' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('body')).not.toContainText(VALOR_VISIVEL);
  await verificarAcessibilidade(page);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Mostrar valores' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(VALOR_VISIVEL);

  await page.goto('/lancamentos');
  await expect(page.getByRole('button', { name: 'Mostrar valores' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(VALOR_VISIVEL);

  await page.getByRole('button', { name: 'Mostrar valores' }).click();
  await expect(page.getByRole('button', { name: 'Ocultar valores' })).toBeVisible();
});
