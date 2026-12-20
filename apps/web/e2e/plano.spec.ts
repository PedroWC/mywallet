import { expect, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

test('T2-O4 CA-P12: Mais → Meu plano mostra o plano e o uso, em 390×844, sem violações de acessibilidade', async ({
  page,
}) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await nav.getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('link', { name: 'Meu plano', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Meu plano' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Limites e uso' })).toBeVisible();
  await expect(page.getByText('Lançamentos no mês')).toBeVisible();
  await verificarAcessibilidade(page);
});

test('T2-O4 CA-P19: admin abre o catálogo de planos e o diálogo de plano de um usuário, em 390×844, sem violações de acessibilidade', async ({
  page,
}) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await nav.getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('link', { name: 'Admin', exact: true }).click();
  await page.getByRole('link', { name: 'Planos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Catálogo de planos' })).toBeVisible();
  await expect(page.getByText('Fundador', { exact: false }).first()).toBeVisible();
  await page.getByRole('button', { name: /Editar plano Gratuito/ }).click();
  await expect(page.getByLabel('Motivo da alteração')).toBeVisible();
  await verificarAcessibilidade(page);
});
