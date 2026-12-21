import { expect, type Page, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

const emCentavos = (texto: string): number => {
  const m = /R\$\s*(−)?([\d.]+),(\d{2})/.exec(texto);
  if (!m) throw new Error(`valor não encontrado em: ${texto}`);
  return (m[1] ? -1 : 1) * Number(`${(m[2] ?? '').replace(/\./g, '')}${m[3]}`);
};

const brl = (c: number) =>
  `R$ ${new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2 }).format(Math.abs(c) / 100)}`.replace(
    'R$ ',
    c < 0 ? '−R$ ' : 'R$ ',
  );

/** Navegação interna (sem recarregar): o limite da API é de 100 req/min por usuário e os specs o compartilham. */
async function irParaMais(page: Page, destino: string): Promise<void> {
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await nav.getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('link', { name: destino, exact: true }).click();
}

async function lerSaldoReserva(page: Page): Promise<number> {
  const saldo = page.getByText('Saldo da reserva').locator('..').locator('p').nth(1);
  await expect(saldo).toContainText('R$');
  return emCentavos((await saldo.textContent()) ?? '');
}

test.use({ timezoneId: 'America/Campo_Grande' });

test('HU-24 #1/#3/#4, HU-26 #1/#2: aporte, meta, relatório anual e CSV', async ({ page }) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);

  await irParaMais(page, 'Reserva');
  const antes = await lerSaldoReserva(page);
  await verificarAcessibilidade(page);

  // Aporte `Res.` de R$ 12,34 com a data de hoje (padrão da folha).
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await nav.getByRole('button', { name: 'Novo lançamento' }).click();
  const valor = page.getByLabel('Valor');
  await expect(valor).toBeFocused();
  await page.getByRole('radio', { name: 'Reserva', exact: true }).check({ force: true });
  for (const tecla of ['1', '2', 'Vírgula', '3', '4']) {
    await page.getByRole('button', { name: tecla, exact: true }).click();
  }
  await expect(valor).toHaveValue('R$ 12,34');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lançamento salvo.' })).toBeVisible();

  await irParaMais(page, 'Reserva');
  await expect(page.getByText('Saldo da reserva').locator('..').locator('p').nth(1)).toHaveText(
    brl(antes + 1234),
  );

  // Meta de R$ 50,00 por mês.
  await page.getByRole('button', { name: 'Definir meta' }).click();
  await page.getByLabel('Tipo de meta').selectOption('VALOR');
  await page.getByLabel('Valor', { exact: true }).fill('50,00');
  await page.getByRole('button', { name: 'Salvar meta' }).click();
  await expect(page.getByText('Meta salva.')).toBeVisible();
  await expect(page.getByText(/^Meta: R\$ 50,00 por mês desde/)).toBeVisible();
  await verificarAcessibilidade(page);

  await nav.getByRole('link', { name: 'Mês' }).click();
  const cartao = page.getByText('Reserva do mês').locator('..');
  await expect(cartao).toContainText('de R$ 50,00');

  // S-18: a linha do mês corrente mostra a meta.
  await irParaMais(page, 'Relatório anual');
  await expect(page).toHaveURL(/\/mais\/anual$/);
  // Abaixo de 1024 px a tabela fica atrás de "Ver em tabela" (T2-O5 UX-07).
  await page.getByRole('button', { name: 'Ver em tabela' }).first().click();
  const tabela = page.getByRole('table', { name: /^Relatório anual \d{4}$/ });
  await expect(tabela).toBeVisible();
  const agora = new Date();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const linha = tabela.getByRole('row', { name: new RegExp(`^${mes}/${agora.getFullYear()}`) });
  const colunaMeta = (await tabela.getByRole('columnheader').allTextContents()).indexOf('Meta da reserva');
  expect(colunaMeta).toBeGreaterThan(0);
  await expect(linha.getByRole('cell').nth(colunaMeta - 1)).toHaveText('R$ 50,00');
  await verificarAcessibilidade(page);

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Exportar CSV' }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^relatorio-anual-\d{4}\.csv$/);
});
