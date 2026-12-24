import { expect, type Page, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

const nav = (page: Page) => page.getByRole('navigation', { name: 'Navegação principal' });

async function irPara(page: Page, ...destinos: string[]): Promise<void> {
  await nav(page).getByRole('link', { name: 'Mais' }).click();
  for (const nome of destinos) await page.getByRole('link', { name: new RegExp(`^${nome}`) }).click();
}

async function semRolagemLateral(page: Page): Promise<void> {
  const [conteudo, janela] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    window.innerWidth,
  ]);
  expect(conteudo).toBeLessThanOrEqual(janela as number);
}

async function alternarTeto(page: Page, ligar: boolean): Promise<void> {
  await irPara(page, 'Configurações', 'Preferências');
  await page.getByLabel('Teto por categoria').setChecked(ligar);
  await page.getByRole('button', { name: 'Salvar preferências' }).click();
  await expect(page.getByText('Preferências salvas.')).toBeVisible();
}

test('TETO CA-01, CA-03, CA-09: ligar, definir o teto, passar dele, ver "Excedido" e desligar, em 360 px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 780 });
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);
  const nome = `Alimentação fora de casa nos fins de semana ${Date.now().toString(36)}`;

  await alternarTeto(page, true);
  await page.getByRole('link', { name: 'Definir tetos' }).click();
  await page.getByRole('button', { name: 'Nova categoria' }).click();
  const folha = page.getByRole('dialog');
  await folha.getByLabel('Nome').fill(nome);
  await folha.getByLabel('Teto por mês (opcional)').fill('100');
  await verificarAcessibilidade(page);
  await semRolagemLateral(page);
  await folha.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Cadastro salvo.' })).toBeVisible();

  await nav(page).getByRole('button', { name: 'Novo lançamento' }).click();
  for (const tecla of ['1', '1', '0', 'Vírgula', '5', '0']) {
    await page.getByRole('button', { name: tecla, exact: true }).click();
  }
  await page.getByLabel('Estabelecimento').fill('Restaurante do teto');
  await page.getByLabel('Categoria', { exact: true }).selectOption({ label: nome });
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lançamento salvo.' })).toBeVisible();

  await nav(page).getByRole('link', { name: 'Mês' }).click();
  const tetos = page.getByRole('region', { name: 'Tetos do mês' });
  const linha = tetos.getByRole('link', { name: new RegExp(nome) });
  await expect(linha).toContainText('Excedido, 111%');
  await expect(linha).toContainText('R$ 110,50 de R$ 100,00');
  await expect(linha).toContainText('R$ 10,50');
  await expect(tetos.getByRole('meter', { name: /: R\$\s110,50 de R\$\s100,00, excedido$/ })).toBeAttached();
  await verificarAcessibilidade(page);
  // Mede só o bloco: o cabeçalho do Mês já passa de 360 px sem os tetos.
  const larguras = await tetos.evaluate((el) => ({
    direita: el.getBoundingClientRect().right,
    sobra: el.scrollWidth - el.clientWidth,
  }));
  expect(larguras.direita).toBeLessThanOrEqual(360);
  expect(larguras.sobra).toBeLessThanOrEqual(0);
  await tetos.screenshot({ path: test.info().outputPath('tetos-360.png') });

  await linha.click();
  await expect(page.getByRole('listitem').filter({ hasText: 'Restaurante do teto' })).toBeVisible();

  // Desligar esconde tudo e devolve o usuário compartilhado ao estado inicial.
  await alternarTeto(page, false);
  await nav(page).getByRole('link', { name: 'Mês' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Tetos do mês' })).toHaveCount(0);
  await expect(page.getByRole('main').getByText(/\bteto/i)).toHaveCount(0);
});
