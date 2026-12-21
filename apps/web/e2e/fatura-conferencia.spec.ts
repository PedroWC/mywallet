import { expect, type Page, test } from '@playwright/test';
import { gerarPdfSintetico, linhasDeFatura } from '../../api/test/support/pdf-sintetico';
import { credenciais, entrar, verificarAcessibilidade } from './apoio';

/** Data de hoje em America/Campo_Grande (a mesma dos padrões da API). */
function hoje(): { ddmm: string; mes: string } {
  const p = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Campo_Grande',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? '';
  return { ddmm: `${v('day')}/${v('month')}`, mes: `${v('year')}-${v('month')}` };
}

function sufixoAleatorio(): string {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from({ length: 6 }, () => letras[Math.floor(Math.random() * letras.length)]).join('');
}

async function digitarValor(page: Page, teclas: string[]): Promise<void> {
  for (const tecla of teclas) await page.getByRole('button', { name: tecla, exact: true }).click();
}

async function lancar(page: Page, estabelecimento: string, teclas: string[], cartao: string): Promise<void> {
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await nav.getByRole('button', { name: 'Novo lançamento' }).click();
  await expect(page.getByLabel('Valor')).toBeFocused();
  await digitarValor(page, teclas);
  await page.getByLabel('Estabelecimento').fill(estabelecimento);
  await page.getByLabel('Meio', { exact: true }).selectOption({ label: cartao });
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lançamento salvo.' })).toBeVisible();
}

test('HU-18 #1, HU-19 #1/#3/#4, HU-20 #2/#3, HU-22 #1: importa fatura sintética, confere, ajusta, cria, fecha e vê a trava', async ({
  page,
}) => {
  const { email, senha } = credenciais();
  const sufixo = sufixoAleatorio();
  const cartao = `Cartão E2E ${sufixo}`;
  const mercado = `Mercado E2E ${sufixo}`;
  const farmacia = `Farmácia E2E ${sufixo}`;
  const { ddmm, mes } = hoje();
  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);

  // S-19: cartão de crédito próprio (fecha dia 31: a competência é o mês da data).
  await page.goto('/mais/cadastros');
  await page.getByRole('button', { name: 'Novo meio de pagamento' }).click();
  await page.getByLabel('Nome').fill(cartao);
  await page.getByLabel('Dia de fechamento').fill('31');
  await page.getByLabel('Dia de vencimento').fill('10');
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByText(cartao)).toBeVisible();

  // Dois lançamentos no cartão, de hoje.
  await page.goto('/mes');
  await lancar(page, mercado, ['4', '5', 'Vírgula', '9', '0'], cartao);
  await lancar(page, farmacia, ['1', '2', 'Vírgula', '5', '0'], cartao);

  const pdf = Buffer.from(
    gerarPdfSintetico({
      paginas: [
        linhasDeFatura(
          [
            `${ddmm} MERCADO E2E ${sufixo} 45,90`,
            `${ddmm} FARMACIA E2E ${sufixo} 7,50`,
            `${ddmm} FOOD TO SAVE ${sufixo} 20,51`,
            `${ddmm} SALDO ANTERIOR 100,00`,
            `${ddmm} PAGAMENTO RECEBIDO -100,00`,
          ],
          '73,91',
        ),
      ],
    }),
  );

  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await nav.getByRole('link', { name: 'Faturas' }).click();
  await expect(page).toHaveURL(/\/faturas$/);
  await page.getByRole('link', { name: 'Importar fatura' }).first().click();
  await expect(page.getByRole('heading', { name: 'Importar fatura', level: 1 })).toBeVisible();
  await expect(page.getByLabel('Cartão').locator('option', { hasText: cartao })).toHaveCount(1);
  await verificarAcessibilidade(page);

  await page.getByLabel('Cartão').selectOption({ label: cartao });
  await page.getByLabel('Mês da fatura').fill(mes);
  await page.getByLabel('Arquivo PDF').setInputFiles({
    name: 'fatura.pdf',
    mimeType: 'application/pdf',
    buffer: pdf,
  });
  await page.getByRole('button', { name: 'Importar', exact: true }).click();

  // S-12: conferência.
  await expect(page).toHaveURL(/\/faturas\/\d+$/);
  await expect(page.getByRole('button', { name: 'Conferido 1' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Divergente 1' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Só na fatura 1' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ignorado 2' })).toBeVisible();
  await verificarAcessibilidade(page);

  await page.getByRole('button', { name: 'Ajustar lançamento' }).click();
  await expect(page.getByRole('button', { name: 'Divergente 1' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Criar lançamento' }).click();
  const folha = page.getByRole('dialog');
  await expect(folha.getByLabel('Estabelecimento')).toBeFocused();
  await folha.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Lançamento criado e conferido.' })).toBeVisible();
  await expect(page.locator('dl').filter({ hasText: 'Diferença' }).first()).toContainText('R$ 0,00');

  await page.getByRole('button', { name: 'Fechar fatura' }).click();
  await page.getByRole('button', { name: 'Confirmar fechamento' }).click();
  await expect(page.getByText(/Fechada em/)).toBeVisible();
  await verificarAcessibilidade(page);

  // Trava (RN-LAN-09): lançamento da fatura fechada.
  await nav.getByRole('link', { name: 'Lançamentos' }).click();
  await page.getByLabel('Buscar').fill(mercado);
  const item = page.getByRole('listitem').filter({ hasText: mercado });
  await expect(item).toContainText('em fatura fechada');
  await item.getByRole('link').first().click();
  await expect(page.getByText('Fatura fechada. Reabra para editar este lançamento.')).toBeVisible();
});
