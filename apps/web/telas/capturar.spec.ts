/**
 * Capturas de tela para o README (`bun run telas`). Não é teste de comportamento: povoa uma conta
 * descartável com dados FICTÍCIOS (família genérica: "Eu", "Ana" e "Pai") e salva os PNGs em
 * `docs/imagens/`. As datas são relativas a hoje (três meses: o atual e os dois anteriores).
 */
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { credenciais, entrar } from '../e2e/apoio';
import {
  abrirApi,
  hojeNoFuso,
  povoarCadastros,
  povoarLancamentos,
  povoarUsuarios,
  preferencias,
} from './povoar';

const DESTINO = join(import.meta.dirname, '../../../docs/imagens');

// ---------------------------------------------------------------- captura

/** Espera a tela assentar: rede ociosa, fontes, nada carregando, nenhum aviso passageiro. */
async function assentar(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts.ready);
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.locator('.animate-pulse')).toHaveCount(0);
  await expect(page.getByText(/Algo deu errado|Não foi possível/)).toHaveCount(0);
  await page.waitForTimeout(300);
}

/** Elementos de `main` que passam da largura e não estão dentro de um contêiner com rolagem própria. */
async function elementosQueEstouram(page: Page, max: number): Promise<string[]> {
  return page.evaluate((limite) => {
    const dentroDeRolagem = (e: Element) => {
      for (let p = e.parentElement; p && p.tagName !== 'BODY'; p = p.parentElement) {
        if (getComputedStyle(p).overflowX !== 'visible') return true;
      }
      return false;
    };
    return [...document.querySelectorAll('body *')]
      .filter((e) => e.getBoundingClientRect().right > limite + 1 && !dentroDeRolagem(e))
      .slice(0, 6)
      .map(
        (e) =>
          `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 50)} (${Math.round(e.getBoundingClientRect().width)} px)`,
      );
  }, max);
}

async function capturar(page: Page, nome: string, inteira = false): Promise<void> {
  await assentar(page);
  // T2-O5 CA-G01: com dados de 12 meses, nenhuma tela pode fazer a página deslizar para o lado.
  const largura = await page.evaluate(() => document.documentElement.scrollWidth);
  const visivel = page.viewportSize()?.width ?? largura;
  const culpados = largura > visivel ? await elementosQueEstouram(page, visivel) : [];
  expect(
    largura,
    `${nome}: a página tem ${largura} px e a tela ${visivel} px; estouram: ${culpados.join(' | ')}`,
  ).toBeLessThanOrEqual(visivel);
  await page.screenshot({
    path: join(DESTINO, nome),
    fullPage: inteira,
    animations: 'disabled',
    caret: 'hide',
  });
}

async function abrir(page: Page, caminho: string, titulo?: RegExp | string): Promise<void> {
  await page.goto(caminho);
  if (titulo) await expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();
  await assentar(page);
}

test('capturas de tela do README', async ({ page }) => {
  mkdirSync(DESTINO, { recursive: true });
  const { email, senha } = credenciais();
  const h = hojeNoFuso();

  // Deslogado.
  await page.goto('/entrar');
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible();
  await capturar(page, 'entrar.png', false);

  const api = await abrirApi(page, email, senha);
  const ids = await povoarCadastros(api);
  const faturaId = await povoarLancamentos(api, ids, h);
  await preferencias(api, true);
  await povoarUsuarios(api, page);
  await page.context().clearCookies();

  await entrar(page, email, senha);
  await expect(page).toHaveURL(/\/mes$/);

  await abrir(page, '/mes');
  await expect(page.getByText(/você (ainda pode gastar|passou do orçamento em)/)).toBeVisible();
  await capturar(page, 'mes.png');

  await page.emulateMedia({ colorScheme: 'dark' });
  await abrir(page, '/mes');
  await capturar(page, 'mes-escuro.png');
  await page.emulateMedia({ colorScheme: 'light' });

  await preferencias(api, false);
  await abrir(page, '/mes');
  await capturar(page, 'mes-simples.png');
  await preferencias(api, true);

  // Lançamento rápido aberto e preenchido (não é salvo).
  await abrir(page, '/mes');
  const nav = page.getByRole('navigation', { name: 'Navegação principal' });
  await nav.getByRole('button', { name: 'Novo lançamento' }).click();
  await expect(page.getByLabel('Valor')).toBeFocused();
  for (const tecla of ['4', '7', 'Vírgula', '9', '0']) {
    await page.getByRole('button', { name: tecla, exact: true }).click();
  }
  await page.getByLabel('Estabelecimento').fill('Hortifruti Boa Safra');
  await page.getByLabel('Meio', { exact: true }).selectOption({ label: 'Pix' });
  await page.getByLabel('Categoria').selectOption({ label: 'Mercado' });
  await page.getByLabel('Estabelecimento').blur();
  // A folha rola ao preencher: volta ao topo para o valor aparecer.
  await page.getByRole('dialog').evaluate((d) => {
    for (const el of [d, ...d.querySelectorAll('*')]) el.scrollTop = 0;
  });
  await capturar(page, 'lancamento-rapido.png', false);
  await page.getByRole('button', { name: 'Fechar' }).first().click();

  await abrir(page, '/lancamentos', 'Lançamentos');
  await capturar(page, 'lancamentos.png', false);

  await abrir(page, `/faturas/${faturaId}`);
  await expect(page.getByRole('button', { name: /^Conferido \d/ })).toBeVisible();
  await capturar(page, 'fatura-conferencia.png');

  await abrir(page, `/mais/a-receber/${ids.ana}`);
  await capturar(page, 'a-receber.png');

  await abrir(page, '/mais/reserva');
  await expect(page.getByText('Saldo da reserva')).toBeVisible();
  await capturar(page, 'reserva.png');

  await abrir(page, '/mais/anual');
  await expect(page.getByRole('region', { name: 'Totais do ano' })).toBeVisible();
  await capturar(page, 'anual.png');

  await fixosEParcelas(page);

  await abrir(page, '/mais/configuracoes', 'Configurações');
  await capturar(page, 'configuracoes.png');

  await abrir(page, '/mais/configuracoes/sessoes', 'Sessões');
  await expect(page.getByText('(Esta sessão)')).toBeVisible();
  await capturar(page, 'configuracoes-sessoes.png');

  await abrir(page, '/mais/admin/usuarios');
  await capturar(page, 'admin-usuarios.png');

  await abrir(page, '/mais');
  await capturar(page, 'mais.png');

  await abrir(page, '/faturas');
  await capturar(page, 'faturas.png');

  await abrir(page, '/mais/cadastros');
  await capturar(page, 'cadastros.png');
});

/** Tira a barra inferior fixa (numa captura de página inteira ela cairia no meio). */
async function esconderBarra(page: Page): Promise<void> {
  await page.addStyleTag({ content: 'nav[aria-label="Navegação principal"] { display: none !important; }' });
}

/** Fixos em cima e Parcelas embaixo, numa imagem só. */
async function fixosEParcelas(page: Page): Promise<void> {
  const tirar = async (caminho: string) => {
    await abrir(page, caminho);
    await esconderBarra(page);
    const png = await page.screenshot({ fullPage: true, animations: 'disabled', caret: 'hide' });
    return png.toString('base64');
  };
  const fixos = await tirar('/mais/fixos');
  const parcelas = await tirar('/mais/parcelas');
  const pagina = await page.context().newPage();
  await pagina.setViewportSize({ width: 390, height: 844 });
  await pagina.setContent(
    `<body style="margin:0;background:#cbd5e1;display:flex;flex-direction:column;gap:6px;width:390px">
      <img style="width:390px;display:block" src="data:image/png;base64,${fixos}">
      <img style="width:390px;display:block" src="data:image/png;base64,${parcelas}">
    </body>`,
  );
  await pagina.waitForLoadState('load');
  await pagina.locator('body').screenshot({ path: join(DESTINO, 'fixos-parcelas.png') });
  await pagina.close();
}
