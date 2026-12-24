import { afterEach, beforeEach, describe, expect, setSystemTime, test } from 'bun:test';
import type { ResumoMesDto, TetoDoMesDto } from '@extrato/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { criarFetchFalso, renderizarComApp, respostaJson, sessaoDto } from '../../../test/utilitarios';
import { CHAVE_MODO_DISCRETO, ProvedorModoDiscreto } from '../../lib/modo-discreto';
import { abrirApp, ocioso, PREFS } from '../lancamentos/testes-lancamentos';
import { TetosDoMes } from './TetosDoMes';
import { resumoMes } from './testes-mes';

beforeEach(() => setSystemTime(new Date('2026-12-07T15:00:00Z')));
afterEach(() => {
  setSystemTime();
  window.localStorage.clear();
});

const teto = (id: number, nome: string, extra: Partial<TetoDoMesDto> = {}): TetoDoMesDto => ({
  categoriaId: id,
  nome,
  teto: 80000,
  consumo: 20000,
  uso: 25,
  situacao: 'NEUTRO',
  ...extra,
});
const MERCADO = teto(7, 'Mercado', { consumo: 85000, uso: 106, situacao: 'EXCEDIDO' });
const LAZER = teto(8, 'Lazer', { consumo: 68000, uso: 85, situacao: 'ATENCAO' });

function abrir(tetos: ResumoMesDto['tetos'], extra: Partial<ResumoMesDto> = {}, prefs = {}) {
  return abrirApp('/mes', {
    'GET /api/v1/mes/resumo': () => respostaJson(200, resumoMes({ tetos, ...extra })),
    'GET /api/v1/preferencias': () =>
      respostaJson(200, { ...PREFS, incluirTerceirosNoSaldo: false, tetoPorCategoria: true, ...prefs }),
  });
}
const secao = () => screen.findByRole('region', { name: 'Tetos do mês' });
const nomes = (s: HTMLElement) =>
  within(s)
    .getAllByRole('meter')
    .map((m) => m.getAttribute('aria-label')?.split(':')[0]);

describe('Tetos do mês (RN-TET, S-04)', () => {
  test('TETO CA-01: com o recurso desligado, o Mês não menciona teto', async () => {
    abrir(null);
    await screen.findByText('Em dezembro você ainda pode gastar');
    await ocioso();
    expect(screen.queryByText(/teto/i)).toBeNull();
    expect(screen.queryByRole('meter')).toBeNull();
  });

  test('TETO CA-09: cada teto diz categoria, consumo, teto e situação, em texto e no medidor', async () => {
    abrir([MERCADO, LAZER, teto(9, 'Farmácia')]);
    const s = await secao();
    expect(
      within(s)
        .getAllByRole('meter')
        .map((m) => m.getAttribute('aria-label')),
    ).toEqual([
      'Mercado: R$ 850,00 de R$ 800,00, excedido',
      'Lazer: R$ 680,00 de R$ 800,00, atenção',
      'Farmácia: R$ 200,00 de R$ 800,00, dentro do teto',
    ]);
    const linha = within(s).getByRole('link', { name: /Mercado/ });
    expect(linha.textContent).toContain('Excedido, 106%');
    expect(linha.textContent).toContain('PassouR$ 50,00');
    expect(linha.getAttribute('href')).toBe('/lancamentos?competencia=2026-12&categoriaId=7');
    expect(within(s).getByRole('link', { name: /Lazer/ }).textContent).toContain('RestaR$ 120,00');
    expect(within(s).getByText('Só o que é seu.')).toBeTruthy();
    expect(within(s).getByRole('link', { name: 'Editar tetos' }).getAttribute('href')).toBe(
      '/mais/cadastros?aba=categorias',
    );
    await ocioso();
  });

  test('com "incluir terceiros" ligado, a legenda não diz que é só o seu', async () => {
    abrir([MERCADO], {}, { incluirTerceirosNoSaldo: true });
    const s = await secao();
    expect(await within(s).findByText('Inclui os gastos de terceiros.')).toBeTruthy();
    expect(within(s).queryByText('Só o que é seu.')).toBeNull();
    await ocioso();
  });

  test('ligado e sem nenhum teto, convida a definir', async () => {
    abrir([]);
    const convite = within(await secao()).getByRole('link', { name: /Definir o primeiro teto/ });
    expect(convite.getAttribute('href')).toBe('/mais/cadastros?aba=categorias');
    await ocioso();
  });

  test('RN-TET-03: mês passado sem teto não convida, porque o teto novo só vale de hoje em diante', async () => {
    abrir([], { periodo: 'PASSADO' });
    const s = await secao();
    expect(within(s).getByText('Nenhum teto valia neste mês.')).toBeTruthy();
    expect(within(s).queryByRole('link', { name: /Definir/ })).toBeNull();
    await ocioso();
  });

  test('até 5 tetos aparecem todos; com 12, os que estão dentro ficam recolhidos até pedir', async () => {
    const dentro = Array.from({ length: 10 }, (_, i) => teto(20 + i, `Dentro ${i}`));
    abrir([MERCADO, LAZER, ...dentro]);
    const s = await secao();
    expect(nomes(s)).toEqual(['Mercado', 'Lazer']);
    const botao = within(s).getByRole('button', { name: /10 dentro do teto/ });
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(botao);
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    expect(nomes(s)).toHaveLength(12);
    fireEvent.click(botao);
    expect(nomes(s)).toHaveLength(2);
    await ocioso();
  });

  test('com exatamente 5 tetos nada é recolhido', async () => {
    abrir([MERCADO, ...[1, 2, 3, 4].map((i) => teto(20 + i, `Dentro ${i}`))]);
    const s = await secao();
    expect(nomes(s)).toHaveLength(5);
    expect(within(s).queryByRole('button')).toBeNull();
    await ocioso();
  });

  test('RN-TET-05: consumo negativo aparece com o valor e uso zero', async () => {
    abrir([teto(7, 'Mercado', { consumo: -1000, uso: 0 })]);
    const s = await secao();
    expect(within(s).getByRole('link', { name: /Mercado/ }).textContent).toContain('Dentro do teto, 0%');
    expect(within(s).getByRole('meter').getAttribute('aria-label')).toContain('-R$ 10,00 de R$ 800,00');
    await ocioso();
  });

  test('modo discreto: nenhum valor dos tetos aparece, nem no medidor', async () => {
    window.localStorage.setItem(CHAVE_MODO_DISCRETO, '1');
    const f = criarFetchFalso({ 'GET /api/v1/preferencias': () => respostaJson(200, PREFS) });
    renderizarComApp(
      <ProvedorModoDiscreto>
        <TetosDoMes tetos={[MERCADO, LAZER]} competencia="2026-12" periodo="ATUAL" />
      </ProvedorModoDiscreto>,
      { fetch: f.fetch, sessaoInicial: sessaoDto('USER') },
    );
    const s = await secao();
    await waitFor(() => expect(f.chamadas).toHaveLength(1));
    await within(s).findByText('Inclui os gastos de terceiros.');
    expect(s.innerHTML).not.toMatch(/\d,\d{2}/);
    expect(within(s).getAllByRole('meter')[0]?.getAttribute('aria-label')).toBe(
      'Mercado: R$ ••• de R$ •••, excedido',
    );
  });

  test('erro no resumo oferece tentar de novo e, depois, mostra os tetos', async () => {
    let falhar = true;
    abrirApp('/mes', {
      'GET /api/v1/mes/resumo': () =>
        falhar ? respostaJson(500, {}) : respostaJson(200, resumoMes({ tetos: [MERCADO] })),
    });
    const botao = await screen.findByRole('button', { name: 'Tentar de novo' });
    falhar = false;
    fireEvent.click(botao);
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Tetos do mês' })).toBeTruthy());
    await ocioso();
  });
});
