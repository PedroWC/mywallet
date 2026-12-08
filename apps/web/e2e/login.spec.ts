import { expect, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

test('HU-01: senha errada avisa; senha certa leva a /mes; /entrar sem violações graves de axe', async ({
  page,
}) => {
  const { email, senha } = credenciais();

  await page.goto('/entrar');
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await verificarAcessibilidade(page);

  // HU-01 #2: senha errada.
  await entrar(page, email, `${senha}-errada`);
  await expect(page.getByText('E-mail ou senha inválidos.')).toBeVisible();
  await expect(page).toHaveURL(/\/entrar$/);

  // HU-01 #1: senha certa.
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);
});
