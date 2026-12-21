import { expect, type Page, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

test.use({ timezoneId: 'America/Campo_Grande' });

/** Navegação interna (sem recarregar): o access token só vive em memória (ADR-09). */
async function irParaMais(page: Page, destino: string): Promise<void> {
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await nav.getByRole('link', { name: 'Mais' }).click();
  await page.getByRole('link', { name: destino, exact: true }).click();
}

async function digitarValor(page: Page, teclas: string[]): Promise<void> {
  for (const tecla of teclas) await page.getByRole('button', { name: tecla, exact: true }).click();
}

test('T2-O3 #8 CA-E14 e #10 CA-D15: etiqueta, divisão e aporte só com valor, em 390×844', async ({
  page,
}) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  const sufixo = Date.now().toString(36);
  const etiqueta = `Viagem ${sufixo}`;
  const compra = `Hotel ${sufixo}`;

  // Responsável para dividir (a conta do e2e só tem o titular).
  await irParaMais(page, 'Cadastros');
  await page.getByRole('tab', { name: 'Responsáveis' }).click();
  await page.getByRole('button', { name: 'Novo responsável' }).click();
  await page.getByLabel('Nome').fill(`Mãe ${sufixo}`);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText(`Mãe ${sufixo}`)).toBeVisible();

  // Etiqueta nova: vazio → cria → aparece com 0 lançamentos.
  await irParaMais(page, 'Etiquetas');
  await page.getByLabel('Nova etiqueta').fill(etiqueta);
  await page.getByRole('button', { name: 'Criar', exact: true }).click();
  await expect(page.getByRole('link', { name: etiqueta })).toBeVisible();
  await verificarAcessibilidade(page);

  // Despesa de R$ 100,01 dividida entre os dois e com a etiqueta.
  await nav.getByRole('button', { name: 'Novo lançamento' }).click();
  await digitarValor(page, ['1', '0', '0', 'Vírgula', '0', '1']);
  await page.getByLabel('Estabelecimento').fill(compra);
  await page.getByRole('button', { name: 'Dividir', exact: true }).click();
  await page.getByRole('checkbox', { name: `Mãe ${sufixo}` }).check();
  await expect(page.getByLabel('Valor de Mãe ' + sufixo)).toHaveValue('R$ 50,00');
  await page.getByRole('button', { name: /Mais opções/ }).click();
  await page.getByRole('checkbox', { name: etiqueta }).check();
  await verificarAcessibilidade(page);
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lançamento salvo.' })).toBeVisible();

  // Aporte: só o valor, sem estabelecimento.
  await nav.getByRole('button', { name: 'Novo lançamento' }).click();
  await page.getByRole('radio', { name: 'Reserva', exact: true }).check({ force: true });
  await expect(page.getByLabel('Estabelecimento')).toHaveCount(0);
  await page.getByRole('button', { name: 'Fechar' }).click();

  // Lista: indicador da divisão e da etiqueta; filtro pela etiqueta.
  await nav.getByRole('link', { name: 'Lançamentos' }).click();
  await page.getByLabel('Buscar').fill(compra);
  const item = page.getByRole('listitem').filter({ hasText: compra });
  await expect(item).toContainText('Dividido em 2');
  await expect(item).toContainText(`#${etiqueta}`);

  await irParaMais(page, 'Etiquetas');
  const linha = page.getByRole('listitem').filter({ hasText: etiqueta });
  await expect(linha).toContainText('1 lançamento');
  await expect(linha).toContainText('R$ 100,01');
});
