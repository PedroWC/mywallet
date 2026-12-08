import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export function credenciais(): { email: string; senha: string } {
  const email = process.env.E2E_EMAIL;
  const senha = process.env.E2E_SENHA;
  if (!email || !senha) throw new Error('E2E_EMAIL e E2E_SENHA não definidas: rode `bun run test:e2e`.');
  return { email, senha };
}

export async function entrar(page: Page, email: string, senha: string): Promise<void> {
  await page.goto('/entrar');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(senha);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

/** axe na página atual: zero violações `serious` ou `critical`. */
export async function verificarAcessibilidade(page: Page): Promise<void> {
  const r = await new AxeBuilder({ page }).analyze();
  const graves = r.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(graves, 'violações graves de acessibilidade').toEqual([]);
}
