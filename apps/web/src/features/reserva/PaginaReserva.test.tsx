import { describe, expect, test } from 'bun:test';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, corpoDe, ocioso } from '../lancamentos/testes-lancamentos';
import { CHAVE_RESUMO_MES } from '../mes/api';
import { resumoMes } from '../mes/testes-mes';
import { reserva } from './testes-reserva';

const ROTA = (r = reserva()) => ({ 'GET /api/v1/reserva': () => respostaJson(200, r) });
const PUT = { 'PUT /api/v1/reserva/meta': () => respostaJson(200, null) };

describe('PaginaReserva (S-17)', () => {
  test('HU-24 #1: saldo e evolução com 12 linhas; atingida, abaixo e sem meta por texto', async () => {
    abrirApp(
      '/mais/reserva',
      ROTA(
        reserva(
          { metaVigente: { tipo: 'VALOR', valor: 50000, desde: '2026-11' } },
          {
            '2026-11': { aportes: 50000, saldoAcumulado: 50000, meta: 50000 },
            '2026-12': { aportes: 10000, saldoAcumulado: 60000, meta: 50000 },
          },
        ),
      ),
    );
    expect(await screen.findByText('Saldo da reserva')).toBeTruthy();
    expect(screen.getByText('Saldo da reserva').nextElementSibling?.textContent).toBe('R$ 600,00');
    const tabela = screen.getByRole('table', { name: 'Evolução por mês' });
    expect(within(tabela).getAllByRole('row').length).toBe(13);
    expect(within(tabela).getAllByText('Meta atingida').length).toBe(1);
    expect(within(tabela).getAllByText('Abaixo da meta').length).toBe(1);
    expect(within(tabela).getAllByText('—').length).toBeGreaterThanOrEqual(10);
    expect(screen.getByText('Meta: R$ 500,00 por mês desde novembro de 2026.')).toBeTruthy();
    await ocioso();
  });

  test('T2-O5 CA-A04: com meta mostra o progresso aportes ÷ meta do mês', async () => {
    abrirApp(
      '/mais/reserva',
      ROTA(
        reserva(
          { metaVigente: { tipo: 'VALOR', valor: 50000, desde: '2026-11' } },
          { '2026-12': { aportes: 12500, saldoAcumulado: 62500, meta: 50000 } },
        ),
      ),
    );
    expect(await screen.findByText('Aportes deste mês')).toBeTruthy();
    const card = screen.getByText('Aportes deste mês').parentElement as HTMLElement;
    expect(card.textContent).toContain('R$ 125,00');
    expect(card.textContent).toContain('R$ 500,00');
    expect(within(card).getByText('25% da meta')).toBeTruthy();
    await ocioso();
  });

  test('T2-O5 CA-A04: sem meta não há progresso e a ação Definir meta continua', async () => {
    abrirApp('/mais/reserva', ROTA(reserva()));
    expect(await screen.findByText('Sem meta definida.')).toBeTruthy();
    expect(screen.queryByText('Aportes deste mês')).toBeNull();
    expect(screen.getByRole('button', { name: 'Definir meta' })).toBeTruthy();
    await ocioso();
  });

  test('meta em percentual por extenso e nota quando o acumulado do mês difere do saldo', async () => {
    abrirApp(
      '/mais/reserva',
      ROTA(
        reserva(
          { saldo: 60000, metaVigente: { tipo: 'PERCENTUAL', percentual: 10, desde: '2026-12' } },
          { '2026-12': { aportes: 90000, saldoAcumulado: 90000 } },
        ),
      ),
    );
    expect(await screen.findByText('Meta: 10% da receita do mês desde dezembro de 2026.')).toBeTruthy();
    expect(screen.getByText('Inclui lançamentos da reserva com data futura nesta competência.')).toBeTruthy();
    await ocioso();
  });

  test('regra 10, RN-ORC-01: com o modo 50/30/20 desligado a S-17 não o menciona', async () => {
    abrirApp(
      '/mais/reserva',
      ROTA(reserva({ metaVigente: { tipo: 'PERCENTUAL', percentual: 20, desde: '2026-12' } })),
    );
    await screen.findByText('Saldo da reserva');
    expect(screen.getByRole('main').textContent).not.toMatch(/50\/30\/20|Necessidades|Desejos|Poupança/);
    await ocioso();
  });

  test('meta percentual com receita 0: texto explicativo e situação sem receita, não Meta atingida', async () => {
    abrirApp(
      '/mais/reserva',
      ROTA(
        reserva(
          { metaVigente: { tipo: 'PERCENTUAL', percentual: 10, desde: '2026-12' } },
          { '2026-12': { aportes: 0, meta: 0 } },
        ),
      ),
    );
    expect(await screen.findByText('10% da receita — sem receita neste mês.')).toBeTruthy();
    const tabela = screen.getByRole('table', { name: 'Evolução por mês' });
    expect(within(tabela).getByText('Sem receita no mês')).toBeTruthy();
    expect(within(tabela).queryByText('Meta atingida')).toBeNull();
    await ocioso();
  });

  test('sem nota quando o acumulado é igual ao saldo', async () => {
    abrirApp('/mais/reserva', ROTA(reserva({}, { '2026-12': { aportes: 60000, saldoAcumulado: 60000 } })));
    await screen.findByText('Saldo da reserva');
    expect(screen.queryByText('Inclui lançamentos da reserva com data futura nesta competência.')).toBeNull();
    await ocioso();
  });

  test('saldo negativo: Reserva negativa e valor com sinal', async () => {
    abrirApp(
      '/mais/reserva',
      ROTA(reserva({ saldo: -5000 }, { '2026-12': { retiradas: 5000, saldoAcumulado: -5000 } })),
    );
    expect(await screen.findByText('Reserva negativa')).toBeTruthy();
    expect(screen.getByText('Saldo da reserva').nextElementSibling?.textContent).toContain('−R$ 50,00');
    await ocioso();
  });

  test('erro: Tentar de novo refaz a consulta', async () => {
    let n = 0;
    abrirApp('/mais/reserva', {
      'GET /api/v1/reserva': () =>
        ++n === 1 ? respostaProblema(500, 'ERRO_INTERNO', 'Falha.') : respostaJson(200, reserva()),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByText('Saldo da reserva')).toBeTruthy();
    expect(n).toBe(2);
    await ocioso();
  });

  test('vazio: mensagem, Novo lançamento abre a folha e Definir meta segue visível', async () => {
    abrirApp('/mais/reserva', ROTA(reserva({ saldo: 0 })));
    expect(await screen.findByText('Nenhum aporte ainda.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Definir meta' })).toBeTruthy();
    const botao = screen
      .getAllByRole('button', { name: 'Novo lançamento' })
      .find((b) => b.closest('main')) as HTMLElement;
    await act(async () => {
      fireEvent.click(botao);
      await import('../lancamentos/FolhaLancamento');
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(await screen.findByRole('dialog', { name: 'Novo lançamento' })).toBeTruthy();
    await ocioso();
  });

  test('HU-24 #3: percentual 10 envia PUT, avisa e devolve o foco ao botão', async () => {
    const f = abrirApp('/mais/reserva', { ...ROTA(), ...PUT });
    fireEvent.click(await screen.findByRole('button', { name: 'Definir meta' }));
    fireEvent.change(screen.getByLabelText('Tipo de meta'), { target: { value: 'PERCENTUAL' } });
    fireEvent.change(screen.getByLabelText('Percentual da receita'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(true));
    expect(await corpoDe(f.chamadas.find((c) => c.method === 'PUT'))).toEqual({
      tipo: 'PERCENTUAL',
      percentual: 10,
    });
    expect(await screen.findByText('Meta salva.')).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Definir meta' })),
    );
    await ocioso();
  });

  test('percentual 0 mostra o erro do schema ligado ao campo', async () => {
    const f = abrirApp('/mais/reserva', { ...ROTA(), ...PUT });
    fireEvent.click(await screen.findByRole('button', { name: 'Definir meta' }));
    fireEvent.change(screen.getByLabelText('Tipo de meta'), { target: { value: 'PERCENTUAL' } });
    fireEvent.change(screen.getByLabelText('Percentual da receita'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));
    const campo = screen.getByLabelText('Percentual da receita');
    await waitFor(() => expect(campo.getAttribute('aria-invalid')).toBe('true'));
    const id = campo.getAttribute('aria-describedby') as string;
    expect(document.getElementById(id)?.textContent).toBe('O percentual mínimo é 1%.');
    expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(false);
    await ocioso();
  });

  test('valor 500,00 envia centavos', async () => {
    const f = abrirApp('/mais/reserva', { ...ROTA(), ...PUT });
    fireEvent.click(await screen.findByRole('button', { name: 'Definir meta' }));
    fireEvent.change(screen.getByLabelText('Valor'), { target: { value: '500,00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(true));
    expect(await corpoDe(f.chamadas.find((c) => c.method === 'PUT'))).toEqual({
      tipo: 'VALOR',
      valor: 50000,
    });
    await screen.findByText('Meta salva.');
    await ocioso();
  });

  test('salvar a meta invalida a reserva e o resumo do mês', async () => {
    const f = abrirApp('/mais/reserva', { ...ROTA(), ...PUT });
    f.queryClient.setQueryData([...CHAVE_RESUMO_MES, '2026-12'], resumoMes());
    fireEvent.click(await screen.findByRole('button', { name: 'Definir meta' }));
    fireEvent.change(screen.getByLabelText('Tipo de meta'), { target: { value: 'NENHUMA' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));
    await screen.findByText('Meta salva.');
    await ocioso();
    expect(f.queryClient.getQueryState([...CHAVE_RESUMO_MES, '2026-12'])?.isInvalidated).toBe(true);
    expect(f.chamadas.filter((c) => c.method === 'GET' && c.url.endsWith('/reserva')).length).toBe(2);
  });

  test('carregando: esqueleto com aria-busy enquanto o GET não responde', async () => {
    abrirApp('/mais/reserva', { 'GET /api/v1/reserva': () => new Promise<Response>(() => {}) });
    expect(await screen.findByText('Carregando…')).toBeTruthy();
    expect(document.querySelector('[aria-busy="true"]')).toBeTruthy();
  });

  // T4: cada entrada inválida numa tela nova, para o erro de uma não mascarar a outra.
  const INVALIDOS: [string, string][] = [
    ['', 'Informe um percentual inteiro, como 10.'],
    ['1e1', 'Informe um percentual inteiro, como 10.'],
    ['0x10', 'Informe um percentual inteiro, como 10.'],
    ['10.5', 'Informe um percentual inteiro, como 10.'],
    ['10,5', 'Informe um percentual inteiro, como 10.'],
    ['-1', 'Informe um percentual inteiro, como 10.'],
    ['1000', 'Informe um percentual inteiro, como 10.'],
    ['0', 'O percentual mínimo é 1%.'],
    ['101', 'O percentual máximo é 100%.'],
  ];
  for (const [entrada, mensagem] of INVALIDOS) {
    test(`RF-RES-02: percentual "${entrada}" é recusado com "${mensagem}" ligado ao campo e sem PUT`, async () => {
      const f = abrirApp('/mais/reserva', { ...ROTA(), ...PUT });
      fireEvent.click(await screen.findByRole('button', { name: 'Definir meta' }));
      fireEvent.change(screen.getByLabelText('Tipo de meta'), { target: { value: 'PERCENTUAL' } });
      fireEvent.change(screen.getByLabelText('Percentual da receita'), { target: { value: entrada } });
      fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));
      const campo = screen.getByLabelText('Percentual da receita');
      await waitFor(() => expect(campo.getAttribute('aria-invalid')).toBe('true'));
      const id = campo.getAttribute('aria-describedby') as string;
      expect(document.getElementById(id)?.textContent).toBe(mensagem);
      expect(document.activeElement === campo).toBe(true);
      expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(false);
      await ocioso();
    });
  }

  test('trocar o tipo limpa o erro do campo', async () => {
    abrirApp('/mais/reserva', { ...ROTA(), ...PUT });
    fireEvent.click(await screen.findByRole('button', { name: 'Definir meta' }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));
    expect(await screen.findByText('Informe um valor válido, como 500,00.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Tipo de meta'), { target: { value: 'PERCENTUAL' } });
    await waitFor(() => expect(screen.queryByText('Informe um valor válido, como 500,00.')).toBeNull());
    await ocioso();
  });

  test('erro sem campo no salvamento é anunciado (role=alert)', async () => {
    abrirApp('/mais/reserva', {
      ...ROTA(),
      'PUT /api/v1/reserva/meta': () => respostaProblema(500, 'ERRO_INTERNO', 'Falha.'),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Definir meta' }));
    fireEvent.change(screen.getByLabelText('Tipo de meta'), { target: { value: 'NENHUMA' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar meta' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    await ocioso();
  });

  test('região da tabela é focável e nomeada', async () => {
    abrirApp('/mais/reserva', ROTA());
    const regiao = await screen.findByRole('region', { name: 'Tabela da evolução da reserva por mês' });
    expect(regiao.getAttribute('tabindex')).toBe('0');
    await ocioso();
  });
});
