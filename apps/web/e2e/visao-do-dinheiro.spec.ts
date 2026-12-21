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

test('T2-O5 CA-F05 CA-F06: Fixos em folha, cria um fixo com o seletor de mês, sem rolagem lateral', async ({
  page,
}) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await irParaMais(page, 'Fixos');
  const nome = `Fixo ${Date.now().toString(36)}`;
  await page.getByRole('button', { name: 'Adicionar fixo' }).first().click();
  const folha = page.getByRole('dialog');
  await folha.getByLabel('Descrição').fill(nome);
  await folha.getByLabel('Valor', { exact: true }).fill('12,34');
  await folha.getByLabel('Dia do mês').fill('7');
  await expect(folha.getByRole('group', { name: 'Começa em' })).toBeVisible();
  await verificarAcessibilidade(page);
  await folha.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cadastro salvo.' })).toBeVisible();
  await page.getByRole('button', { name: `Ações de ${nome}` }).click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Pausar' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Excluir' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByRole('button', { name: `Ações de ${nome}` })).toHaveCount(0);
  const largura = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(largura).toBeLessThanOrEqual(390);
});
