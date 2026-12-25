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

test('C-01 CA-09 (HU-11 #5): excluir e desfazer um lançamento dividido e um de fixo; o mês volta igual, em 390×844', async ({
  page,
}) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  const sufixo = Date.now().toString(36);
  const pessoa = `Tia ${sufixo}`;
  const compra = `Pousada ${sufixo}`;
  const fixo = `Internet ${sufixo}`;

  await irParaMais(page, 'Cadastros');
  await page.getByRole('tab', { name: 'Responsáveis' }).click();
  await page.getByRole('button', { name: 'Novo responsável' }).click();
  await page.getByLabel('Nome').fill(pessoa);
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText(pessoa)).toBeVisible();

  await irParaMais(page, 'Fixos');
  await page.getByRole('button', { name: 'Adicionar fixo' }).first().click();
  const folha = page.getByRole('dialog');
  await folha.getByLabel('Descrição').fill(fixo);
  await folha.getByLabel('Valor', { exact: true }).fill('99,90');
  await folha.getByLabel('Dia do mês').fill('10');
  await folha.getByRole('button', { name: 'Salvar' }).click();
  await expect(folha).toHaveCount(0);
  await page
    .getByRole('button', { name: /^Gerar fixos/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Fixos gerados' })).toBeVisible();

  await nav.getByRole('button', { name: 'Novo lançamento' }).click();
  await digitarValor(page, ['8', '0', 'Vírgula', '0', '1']);
  await page.getByLabel('Estabelecimento').fill(compra);
  await page.getByRole('button', { name: 'Dividir', exact: true }).click();
  await page.getByRole('checkbox', { name: pessoa }).check();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lançamento salvo.' })).toBeVisible();

  /** Resumo do mês como a API o entrega à tela: totais, por cartão, por responsável e por categoria. */
  const resumoDoMes = async () => {
    await nav.getByRole('link', { name: 'Lançamentos' }).click();
    await page.reload();
    // A tela pede também o mês anterior, para comparar; as duas respostas chegam em qualquer ordem.
    const resposta = page.waitForResponse(
      async (r) => r.url().includes('/mes/resumo') && r.ok() && (await r.json()).periodo === 'ATUAL',
    );
    await nav.getByRole('link', { name: 'Mês' }).click();
    return (await resposta).json();
  };
  const antes = await resumoDoMes();

  await nav.getByRole('link', { name: 'Lançamentos' }).click();
  for (const nome of [compra, fixo]) {
    await page.getByLabel('Buscar').fill(sufixo);
    const item = page.getByRole('listitem').filter({ hasText: nome });
    await page.getByRole('button', { name: `Ações de ${nome}` }).click();
    await item.getByRole('button', { name: 'Excluir', exact: true }).click();
    await item.getByRole('button', { name: 'Confirmar', exact: true }).click();
    const aviso = page.getByRole('status').filter({ hasText: 'Excluído.' });
    await expect(aviso).toBeVisible();
    await expect(item).toHaveCount(0);
    if (nome === compra) await verificarAcessibilidade(page);
    // Pelo teclado: foco no botão e Enter.
    await aviso.getByRole('button', { name: 'Desfazer' }).press('Enter');
    await expect(page.getByRole('status').filter({ hasText: 'Lançamento de volta.' })).toBeVisible();
    await expect(item).toHaveCount(1);
  }
  await expect(page.getByRole('listitem').filter({ hasText: compra })).toContainText('Dividido em 2');
  expect(await resumoDoMes()).toEqual(antes);
});
