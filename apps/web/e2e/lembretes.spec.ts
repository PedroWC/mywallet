import { expect, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

// O servidor do e2e tem SMTP (falso), então os lembretes estão disponíveis; a rotina não roda em NODE_ENV=test.
test('LEM CA-01, RN-LEM-01: liga o lembrete em Preferências, a escolha fica e o formulário cabe em 360 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);
  await page.goto('/mais/configuracoes/preferencias');

  const grupo = page.getByRole('group', { name: 'Lembretes por e-mail' });
  const faturas = page.getByRole('checkbox', { name: 'Faturas do cartão' });
  const fixos = page.getByRole('checkbox', { name: 'Contas fixas' });
  await expect(faturas).toBeEnabled();
  await expect(faturas).not.toBeChecked();
  await expect(fixos).not.toBeChecked();
  await expect(grupo).toContainText('Avisamos 3 dias antes. O e-mail não mostra valores.');
  await verificarAcessibilidade(page);
  // Só o formulário: o cabeçalho das subpáginas de Configurações já passa de 360 px, com ou sem os lembretes.
  const direita = await page
    .locator('form')
    .evaluate((f) => Math.max(...[...f.querySelectorAll('*')].map((e) => e.getBoundingClientRect().right)));
  expect(direita).toBeLessThanOrEqual(360);

  await faturas.check();
  await page.getByRole('button', { name: 'Salvar preferências' }).click();
  await expect(page.getByText('Preferências salvas.')).toBeVisible();
  await page.reload();
  await expect(faturas).toBeChecked();
  await expect(fixos).not.toBeChecked();

  // Volta ao padrão: o usuário do e2e é o mesmo dos outros specs.
  await faturas.uncheck();
  await page.getByRole('button', { name: 'Salvar preferências' }).click();
  await expect(page.getByText('Preferências salvas.')).toBeVisible();
});
