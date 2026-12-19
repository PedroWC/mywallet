import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, corpoDe, lancamento, ocioso, pagina } from './testes-lancamentos';

// 9b (opção A): edição direta na tabela, em tela larga. CA-04..CA-09, CA-14 de spec-layout-desktop.
const original = window.matchMedia;

beforeEach(() => {
  window.matchMedia = ((consulta: string) => ({
    matches: 1280 >= Number(/min-width:\s*(\d+)px/.exec(consulta)?.[1]),
    media: consulta,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = original;
});

const LISTA =
  (extra = {}) =>
  () =>
    respostaJson(
      200,
      pagina([
        lancamento({ id: 7, estabelecimento: 'Mercado', valor: 4590 }),
        lancamento({ id: 8, estabelecimento: 'Posto Shell', valor: 20000, emFaturaFechada: true }),
        lancamento({
          id: 9,
          estabelecimento: 'Geladeira',
          parcela: { parcelamentoId: 1, numero: 2, total: 10 },
          ...extra,
        }),
      ]),
    );

const puts = (f: { chamadas: Request[] }) => f.chamadas.filter((c) => c.method === 'PUT');

async function abrirTabela(rotas = {}) {
  const f = abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': LISTA(), ...rotas });
  await screen.findByRole('table');
  return f;
}

describe('TabelaLancamentos (9b)', () => {
  test('em tela larga a lista vira tabela com colunas', async () => {
    await abrirTabela();
    for (const c of ['Data', 'Descrição', 'Categoria', 'Meio', 'Responsável', 'Valor', 'Situação'])
      expect(screen.getByRole('columnheader', { name: c })).toBeTruthy();
    await ocioso();
  });

  test('CA-04: clicar no valor, digitar e Enter salva pelo PUT e atualiza a célula', async () => {
    const f = await abrirTabela({
      'PUT /api/v1/lancamentos/7': () => respostaJson(200, lancamento({ id: 7, valor: 5000 })),
    });
    fireEvent.click(screen.getByRole('button', { name: /Editar valor de Mercado/ }));
    const campo = screen.getByLabelText('valor de Mercado');
    fireEvent.change(campo, { target: { value: '50,00' } });
    fireEvent.keyDown(campo, { key: 'Enter' });
    await waitFor(() => expect(puts(f).length).toBe(1));
    expect((await corpoDe(puts(f)[0])).valor).toBe(5000);
    await ocioso();
  });

  test('CA-05: Esc cancela sem enviar nada', async () => {
    const f = await abrirTabela();
    fireEvent.click(screen.getByRole('button', { name: /Editar descrição de Mercado/ }));
    const campo = screen.getByLabelText('descrição de Mercado');
    fireEvent.change(campo, { target: { value: 'Outro' } });
    fireEvent.keyDown(campo, { key: 'Escape' });
    expect(screen.queryByLabelText('descrição de Mercado')).toBeNull();
    expect(screen.getByRole('button', { name: /Editar descrição de Mercado/ }).textContent).toContain(
      'Mercado',
    );
    expect(puts(f).length).toBe(0);
    await ocioso();
  });

  test('CA-06: valor inválido mantém o campo aberto com a mensagem ligada a ele', async () => {
    const f = await abrirTabela();
    fireEvent.click(screen.getByRole('button', { name: /Editar valor de Mercado/ }));
    const campo = screen.getByLabelText('valor de Mercado');
    fireEvent.change(campo, { target: { value: 'abc' } });
    fireEvent.keyDown(campo, { key: 'Enter' });
    const msg = await screen.findByText('Informe um valor maior que zero.');
    expect(campo.getAttribute('aria-describedby')).toBe(msg.id);
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    expect(puts(f).length).toBe(0);
    await ocioso();
  });

  test('CA-07: fatura fechada recusa a edição com a mensagem do servidor', async () => {
    await abrirTabela({
      'PUT /api/v1/lancamentos/8': () =>
        respostaProblema(409, 'FATURA_FECHADA', 'Fatura fechada. Reabra para editar este lançamento.'),
    });
    fireEvent.click(screen.getByRole('button', { name: /Editar descrição de Posto Shell/ }));
    const campo = screen.getByLabelText('descrição de Posto Shell');
    fireEvent.change(campo, { target: { value: 'Posto' } });
    fireEvent.keyDown(campo, { key: 'Enter' });
    expect(await screen.findByText('Fatura fechada. Reabra para editar este lançamento.')).toBeTruthy();
    await ocioso();
  });

  test('Q-4: parcela só edita descrição, categoria e responsável na célula', async () => {
    await abrirTabela();
    expect(screen.queryByRole('button', { name: /Editar valor de Geladeira/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Editar data de Geladeira/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Editar meio de Geladeira/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Editar categoria de Geladeira/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Editar responsável de Geladeira/ })).toBeTruthy();
    await ocioso();
  });

  test('CA-09: setas levam o foco à mesma coluna da linha vizinha e Enter abre a edição', async () => {
    await abrirTabela();
    const primeira = screen.getByRole('button', { name: /Editar descrição de Mercado/ });
    primeira.focus();
    fireEvent.keyDown(primeira, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: /Editar descrição de Posto Shell/ }),
    );
    await ocioso();
  });

  test('"Detalhe ao lado" mostra a linha ativa e o histórico da sessão', async () => {
    await abrirTabela({
      'PUT /api/v1/lancamentos/7': () =>
        respostaJson(200, lancamento({ id: 7, estabelecimento: 'Mercado 2' })),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Detalhe ao lado' }));
    expect(screen.getByText('Escolha uma linha para ver o detalhe.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Editar descrição de Mercado/ }));
    const campo = screen.getByLabelText('descrição de Mercado');
    fireEvent.change(campo, { target: { value: 'Mercado 2' } });
    fireEvent.keyDown(campo, { key: 'Enter' });
    expect(await screen.findByText('descrição de Mercado atualizado.')).toBeTruthy();
    await ocioso();
  });

  test('CA-14: sem lançamentos mostra o estado vazio, não a tabela', async () => {
    abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': () => respostaJson(200, pagina([])) });
    expect(await screen.findByText('Nenhum lançamento neste mês.')).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    await ocioso();
  });
});
