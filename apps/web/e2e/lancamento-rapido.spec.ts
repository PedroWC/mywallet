import { expect, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

test('HU-09 #1/#2, HU-12 #1: lançamento rápido pela barra inferior aparece na lista com o total', async ({
  page,
}) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);

  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await nav.getByRole('button', { name: 'Novo lançamento' }).click();

  const valor = page.getByLabel('Valor');
  await expect(valor).toBeFocused();
  for (const tecla of ['4', '5', 'Vírgula', '9', '0']) {
    await page.getByRole('button', { name: tecla, exact: true }).click();
  }
  await expect(valor).toHaveValue('R$ 45,90');

  await page.getByLabel('Estabelecimento').fill('Padaria Pão Quente');
  await verificarAcessibilidade(page);

  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lançamento salvo.' })).toBeVisible();

  await nav.getByRole('link', { name: 'Lançamentos' }).click();
  await expect(page).toHaveURL(/\/lancamentos/);
  // Os specs compartilham usuário e mês: restringe o total ao próprio lançamento.
  await page.getByLabel('Buscar').fill('Padaria Pão Quente');
  const item = page.getByRole('listitem').filter({ hasText: 'Padaria Pão Quente' });
  await expect(item).toBeVisible();
  await expect(item).toContainText('R$ 45,90');
  const total = page.getByText('Total do filtro').locator('..');
  await expect(total).toContainText('R$ 45,90');
  await verificarAcessibilidade(page);
});
