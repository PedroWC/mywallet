import { expect, type Page, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

/** Navegação interna: recarregar perderia o access token, que vive só em memória (ADR-09). */
async function irParaMais(page: Page, destino: string): Promise<void> {
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await nav.getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('link', { name: destino, exact: true }).click();
}

test.use({ timezoneId: 'America/Campo_Grande' });

test('T2-O2 (#2, #3): Anual mostra as categorias ao longo do ano e Parcelas, a projeção, sem violação de acessibilidade', async ({
  page,
}) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);

  await irParaMais(page, 'Relatório anual');
  await expect(page.getByRole('heading', { name: 'Categorias ao longo do ano' })).toBeVisible();
  // Com ou sem despesas no ano, o bloco responde: tabela ou mensagem de vazio, nunca erro.
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toHaveCount(0);
  await verificarAcessibilidade(page);

  await irParaMais(page, 'Parcelas');
  await expect(page.getByRole('heading', { name: 'Quanto já está comprometido' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toHaveCount(0);
  await verificarAcessibilidade(page);
});

test('T2-O2 (#5): a tela de Fixos abre sem erro e sem violação de acessibilidade', async ({ page }) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await irParaMais(page, 'Fixos');
  await expect(page.getByRole('heading', { name: 'Fixos', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toHaveCount(0);
  await verificarAcessibilidade(page);
});
