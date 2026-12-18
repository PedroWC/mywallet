import { expect, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

// RN-USR-13: o admin ajusta o limite do token de API de um usuário e volta ao padrão do papel.
test('CA-L11, CA-L12: admin ajusta e restaura o limite do token de API na tela de usuários', async ({
  page,
}) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);
  await page.goto('/mais/admin/usuarios');

  const linha = page.getByRole('listitem').filter({ hasText: email });
  await linha.getByRole('button', { name: /^Ações de / }).click();
  await linha.getByRole('button', { name: 'Limites do token de API' }).click();

  const dialogo = page.getByRole('dialog', { name: /^Limites do token de API de / });
  await expect(dialogo).toContainText('Hoje: 100 por minuto e 1000 por dia.');
  await expect(dialogo.getByLabel('Por minuto')).toBeFocused();
  await verificarAcessibilidade(page);

  // Valor inválido: erro no campo, nada gravado.
  await dialogo.getByLabel('Por dia').fill('0');
  await dialogo.getByRole('button', { name: 'Salvar limites' }).click();
  await expect(dialogo.getByRole('alert')).toContainText('O limite mínimo é 1.');
  await verificarAcessibilidade(page);

  // Ajuste por minuto; por dia vazio = padrão do papel.
  await dialogo.getByLabel('Por dia').fill('');
  await dialogo.getByLabel('Por minuto').fill('7');
  await dialogo.getByRole('button', { name: 'Salvar limites' }).click();
  await expect(dialogo).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'Limites salvos.' })).toBeVisible();

  // A listagem reflete o ajuste.
  await linha.getByRole('button', { name: /^Ações de / }).click();
  await linha.getByRole('button', { name: 'Limites do token de API' }).click();
  await expect(dialogo).toContainText('Hoje: 7 por minuto e 1000 por dia.');
  await expect(dialogo.getByLabel('Por minuto')).toHaveValue('7');

  // Restaura o padrão do papel para não deixar o ADMIN e2e ajustado.
  await dialogo.getByLabel('Por minuto').fill('');
  await dialogo.getByRole('button', { name: 'Salvar limites' }).click();
  await expect(dialogo).toHaveCount(0);
  await linha.getByRole('button', { name: /^Ações de / }).click();
  await linha.getByRole('button', { name: 'Limites do token de API' }).click();
  await expect(dialogo).toContainText('Hoje: 100 por minuto e 1000 por dia.');
});
