import { expect, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

// T2-O5 UX-03 (CA-C02..C05, CA-G01): cadastros em lista e folha, fluxo crítico em 390×844.
test('T2-O5 CA-C03 CA-C05: criar meio na folha, inativar com Desfazer, sem rolagem lateral', async ({
  page,
}) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  const nome = `Cartão ${Date.now().toString(36)}`;

  await nav.getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('link', { name: 'Cadastros', exact: true }).click();
  await expect(page.getByRole('tablist', { name: 'Cadastros' })).toBeVisible();

  await page.getByRole('button', { name: 'Novo meio de pagamento' }).click();
  const folha = page.getByRole('dialog');
  await folha.getByLabel('Nome').fill(nome);
  await folha.getByLabel('Dia de fechamento').fill('10');
  await folha.getByLabel('Dia de vencimento').fill('17');
  await verificarAcessibilidade(page);
  await folha.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cadastro salvo.' })).toBeVisible();
  await expect(page.getByRole('button', { name: new RegExp(nome) })).toBeVisible();

  await page.getByRole('button', { name: new RegExp(nome) }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Inativar' }).click();
  const aviso = page.getByRole('status').filter({ hasText: `${nome} inativado.` });
  await expect(aviso).toBeVisible();
  await aviso.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByRole('button', { name: new RegExp(nome) })).toBeVisible();

  const largura = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(largura).toBeLessThanOrEqual(390);
});
