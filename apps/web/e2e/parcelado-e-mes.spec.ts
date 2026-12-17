import { expect, type Page, test } from '@playwright/test';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

/** Troca de mês e espera o título mudar (evita ler o resumo do mês anterior). */
async function irPara(page: Page, botao: 'Próximo mês' | 'Mês anterior'): Promise<void> {
  const titulo = page.getByRole('heading', { level: 1 });
  const antes = await titulo.textContent();
  await page.getByRole('button', { name: botao }).click();
  await expect(titulo).not.toHaveText(antes ?? '');
}

const MEIO = 'Conta própria (Pix/débito)';

/** Lê o total de despesas (soma de "Por cartão") e a linha do meio em "Por cartão", em centavos (0 se o mês estiver vazio). */
async function lerMes(page: Page): Promise<{ despesas: number; meio: number }> {
  await expect(
    page
      .getByText(/você (ainda pode gastar|passou do orçamento em)|sobraram|faltaram|Previsto para/)
      .or(page.getByText(/Nada lançado em/)),
  ).toBeVisible();
  const aoVivo = async () => {
    // O resumo não exibe mais "Despesas R$ x": o total das saídas é a soma das linhas de "Por cartão".
    const linhas = await page
      .getByRole('tabpanel')
      .getByRole('listitem')
      .allTextContents()
      .catch(() => [] as string[]);
    const despesas = linhas.reduce((soma, t) => {
      const m = /R\$\s*([\d.]+),(\d{2})/.exec(t);
      return soma + (m ? Number(`${(m[1] ?? '').replace(/\./g, '')}${m[2]}`) : 0);
    }, 0);
    const linha = page.getByRole('listitem').filter({ hasText: MEIO });
    const t =
      (await linha
        .first()
        .textContent({ timeout: 500 })
        .catch(() => null)) ?? '';
    const l = /R\$\s*([\d.]+),(\d{2})/.exec(t);
    return { despesas, meio: l ? Number(`${(l[1] ?? '').replace(/\./g, '')}${l[2]}`) : 0 };
  };
  await page.waitForLoadState('networkidle');
  return aoVivo();
}

test('HU-15 #1/#2, HU-16 #1/#2: compra parcelada aparece no resumo deste mês e do próximo', async ({
  page,
}) => {
  const { email, senha } = credenciais();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);

  // Linha de base (os specs compartilham usuário e mês): asserções relativas.
  const antesAtual = await lerMes(page);
  await irPara(page, 'Próximo mês');
  const antesProximo = await lerMes(page);
  await irPara(page, 'Mês anterior');
  await lerMes(page);

  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await nav.getByRole('button', { name: 'Novo lançamento' }).click();
  const valor = page.getByLabel('Valor da parcela').or(page.getByLabel('Valor'));
  await expect(valor).toBeFocused();
  for (const tecla of ['1', '1', '2', 'Vírgula', '4', '7']) {
    await page.getByRole('button', { name: tecla, exact: true }).click();
  }
  await expect(valor).toHaveValue('R$ 112,47');
  await page.getByLabel('Estabelecimento').fill('Capacete E2E');
  // O meio padrão é o último usado (outros specs criam cartões): fixa o meio esperado.
  await page.getByLabel('Meio', { exact: true }).selectOption({ label: MEIO });
  await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByLabel('Parcelar').check();
  await page.getByLabel('Número de parcelas').fill('4');
  await verificarAcessibilidade(page);
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();

  const previa = page.getByRole('region', { name: 'Prévia das parcelas' });
  await expect(previa.getByRole('listitem')).toHaveCount(4);
  await expect(previa).toContainText('Total R$ 449,88');
  await verificarAcessibilidade(page);
  await previa.getByRole('button', { name: 'Confirmar parcelamento' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Parcelamento salvo.' })).toBeVisible();

  // Mês atual: +R$ 112,47 em Despesas e na linha do meio padrão.
  await expect
    .poll(async () => lerMes(page), { timeout: 10_000 })
    .toEqual({ despesas: antesAtual.despesas + 11247, meio: antesAtual.meio + 11247 });
  await verificarAcessibilidade(page);

  // Próximo mês: +R$ 112,47.
  await irPara(page, 'Próximo mês');
  await expect
    .poll(async () => lerMes(page), { timeout: 10_000 })
    .toEqual({ despesas: antesProximo.despesas + 11247, meio: antesProximo.meio + 11247 });

  await page.getByRole('link', { name: new RegExp(MEIO.replace(/[()/]/g, '\\$&')) }).click();
  await expect(page).toHaveURL(/\/lancamentos/);
  await expect(page.getByRole('listitem').filter({ hasText: 'Capacete E2E 2/4' })).toBeVisible();
});
