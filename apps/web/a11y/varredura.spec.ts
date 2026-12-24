/** Varredura de acessibilidade (`bun run a11y`). Não é teste de comportamento: relata, não reprova. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { type Browser, expect, type Page, test } from '@playwright/test';
import { credenciais, entrar } from '../e2e/apoio';
import {
  type Api,
  abrirApi,
  hojeNoFuso,
  povoarCadastros,
  povoarLancamentos,
  povoarUsuarios,
  preferencias,
} from '../telas/povoar';
import { ROTAS_AUDITADAS, type RotaAuditada } from './rotas';

const SAIDA = join(import.meta.dirname, '../test-results/a11y.json');
const PAGINAS_JUNTAS = 4;
const TEMAS = ['light', 'dark'] as const;
const LARGURAS = [360, 1440] as const;

type Visita = {
  rota: RotaAuditada;
  url: string;
  conta: 'vazia' | 'povoada';
  tema: (typeof TEMAS)[number];
  largura: (typeof LARGURAS)[number];
};
type Achado = {
  rota: string;
  conta: string;
  tema: string;
  largura: number;
  regra: string;
  gravidade: string;
  alvos: string[];
};

const comParametros = (r: RotaAuditada) => r.caminho.includes(':');

async function visitar(page: Page, v: Visita): Promise<Achado[]> {
  await page.setViewportSize({ width: v.largura, height: 900 });
  await page.emulateMedia({ colorScheme: v.tema, reducedMotion: 'reduce' });
  await page.goto(`/${v.url}`);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page }).analyze();
  const larguraReal = await page.evaluate(() => document.documentElement.scrollWidth);
  const estouro =
    larguraReal > v.largura
      ? [{ id: 'rolagem-lateral', impact: 'projeto', nodes: [{ target: [`${larguraReal} px`] }] }]
      : [];
  return [...violations, ...estouro].map((x) => ({
    rota: v.rota.caminho,
    conta: v.conta,
    tema: v.tema,
    largura: v.largura,
    regra: x.id,
    gravidade: x.impact ?? 'sem gravidade',
    alvos: x.nodes.map((n) => n.target.join(' ')),
  }));
}

/** O axe não aceita `browser.newPage()`: precisa abrir outra página no mesmo contexto. */
const abrirPagina = async (browser: Browser) => (await browser.newContext()).newPage();

/** Divide as visitas entre páginas abertas ao mesmo tempo, cada uma com a própria sessão. */
async function visitarTodas(browser: Browser, visitas: Visita[]): Promise<Achado[]> {
  const fila = [...visitas];
  const { email, senha } = credenciais();
  const partes = await Promise.all(
    Array.from({ length: PAGINAS_JUNTAS }, async () => {
      const [comSessao, semSessao] = [await abrirPagina(browser), await abrirPagina(browser)];
      await entrar(comSessao, email, senha);
      await expect(comSessao).toHaveURL(/\/mes$/);
      const achados: Achado[] = [];
      for (let v = fila.shift(); v; v = fila.shift()) {
        achados.push(...(await visitar(v.rota.sessao === 'NENHUMA' ? semSessao : comSessao, v)));
      }
      await comSessao.context().close();
      await semSessao.context().close();
      return achados;
    }),
  );
  return partes.flat();
}

/** Troca os `:parâmetros` por ids e links de verdade da conta povoada. */
async function enderecos(api: Api, faturaId: number, responsavelId: number): Promise<Record<string, string>> {
  const { itens: lancamentos } = await api.get<{ itens: { id: number }[] }>('/lancamentos');
  const { itens } = await api.get<{ itens: { id: number }[] }>(`/faturas/${faturaId}`);
  const { itens: usuarios } = await api.get<{ itens: { id: string; email: string }[] }>('/admin/usuarios');
  const ana = usuarios.find((u) => u.email === 'ana@example.com');
  const convite = await api.enviar<{ link: string }>('POST', '/admin/convites', {
    email: 'davi@example.com',
    papel: 'USER',
    validadeDias: 7,
  });
  const redefinicao = await api.enviar<{ link: string }>(
    'POST',
    `/admin/usuarios/${ana?.id}/link-redefinicao`,
    {},
  );
  const caminhoDo = (link: string) => new URL(link).pathname.slice(1);
  return {
    'lancamentos/:id': `lancamentos/${lancamentos[0]?.id}`,
    'faturas/:id': `faturas/${faturaId}`,
    'faturas/:id/itens/:itemId': `faturas/${faturaId}/itens/${itens[0]?.id}`,
    'mais/a-receber/:responsavelId': `mais/a-receber/${responsavelId}`,
    'convite/:token': caminhoDo(convite.link),
    'redefinir-senha/:token': caminhoDo(redefinicao.link),
    // O link de cadastro só sai por e-mail: aqui vale a tela de link inválido.
    'confirmar-cadastro/:token': `confirmar-cadastro/${'x'.repeat(43)}`,
  };
}

test('varredura de acessibilidade', async ({ page, browser }) => {
  const { email, senha } = credenciais();
  const vazias = ROTAS_AUDITADAS.filter((r) => r.sessao !== 'NENHUMA' && !comParametros(r));
  const naVazia = await visitarTodas(
    browser,
    vazias.map((rota) => ({ rota, url: rota.caminho, conta: 'vazia', tema: 'light', largura: 360 })),
  );

  const api = await abrirApi(page, email, senha);
  const ids = await povoarCadastros(api);
  const faturaId = await povoarLancamentos(api, ids, hojeNoFuso());
  await preferencias(api, true);
  await povoarUsuarios(api, page);
  const reais = await enderecos(api, faturaId, ids.ana);

  const visitas = ROTAS_AUDITADAS.flatMap((rota) =>
    TEMAS.flatMap((tema) =>
      LARGURAS.map(
        (largura): Visita => ({
          rota,
          url: reais[rota.caminho] ?? rota.caminho,
          conta: 'povoada',
          tema,
          largura,
        }),
      ),
    ),
  );
  const achados = [...naVazia, ...(await visitarTodas(browser, visitas))];

  mkdirSync(join(SAIDA, '..'), { recursive: true });
  writeFileSync(SAIDA, JSON.stringify(achados, null, 2));
  const porRegra = Map.groupBy(achados, (a) => `${a.gravidade.padEnd(13)} ${a.regra}`);
  console.log(`\n${visitas.length + vazias.length} páginas abertas, ${achados.length} achados.`);
  for (const [regra, itens] of [...porRegra].sort()) {
    console.log(`${regra}: ${[...new Set(itens.map((a) => a.rota))].sort().join(', ')}`);
  }
  console.log(`Detalhe: ${SAIDA}`);
});
