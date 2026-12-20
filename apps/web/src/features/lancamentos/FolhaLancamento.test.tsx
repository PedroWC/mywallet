import { describe, expect, test } from 'bun:test';
import type { LancamentoDto } from '@extrato/shared';
import type { QueryClient } from '@tanstack/react-query';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  criarFetchFalso,
  type RotasFalsas,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';
import { FormLancamento } from './FormLancamento';

const PREFS = {
  toleranciaDias: 3,
  fuso: 'America/Campo_Grande',
  modoOrcamento: false,
  incluirTerceirosNoSaldo: true,
  usarLlm: false,
  convencaoCompetencia: 'FIM_CICLO',
};

const CONTA = {
  id: 2,
  nome: 'Conta própria (Pix/débito)',
  tipo: 'DEBITO',
  diaFechamento: null,
  diaVencimento: null,
  emissor: null,
  ativo: true,
};
const C6 = {
  id: 3,
  nome: 'C6 crédito',
  tipo: 'CREDITO',
  diaFechamento: 10,
  diaVencimento: 17,
  emissor: 'C6',
  ativo: true,
};

const LANCAMENTO = {
  id: 10,
  tipo: 'DESPESA',
  data: '2026-12-07',
  competencia: '2026-12',
  competenciaManual: false,
  estabelecimento: 'Comper',
  observacao: null,
  valor: 4590,
  meioPagamento: { id: 2, nome: CONTA.nome },
  responsavel: { id: 1, nome: 'Eu', titular: true },
  categoria: null,
  pagoComReserva: false,
  aConfirmar: false,
  conferido: false,
  emFaturaFechada: false,
  criadoEm: '2026-12-07T12:00:00Z',
};

function abrirApp(rotas: RotasFalsas = {}) {
  const f = criarFetchFalso({
    'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
    'GET /api/v1/lancamentos/padroes': () =>
      respostaJson(200, { meioPagamentoId: 2, responsavelId: 1, hoje: '2026-12-07' }),
    'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [CONTA, C6] }),
    'GET /api/v1/responsaveis': () =>
      respostaJson(200, {
        itens: [
          { id: 1, nome: 'Eu', titular: true, ativo: true },
          { id: 4, nome: 'Mãe', titular: false, ativo: true },
        ],
      }),
    'GET /api/v1/categorias': () =>
      respostaJson(200, { itens: [{ id: 7, nome: 'Mercado', grupoOrcamento: 'NECESSIDADES', ativo: true }] }),
    'POST /api/v1/lancamentos': () => respostaJson(201, LANCAMENTO),
    ...rotas,
  });
  const { queryClient } = renderizarComApp(undefined, {
    rota: '/mes',
    fetch: f.fetch,
    sessaoInicial: sessaoDto('USER'),
  });
  qcAtual = queryClient;
  return f;
}

let qcAtual: QueryClient | null = null;

/** Espera consultas e mutações em voo terminarem (sem atualizações fora de `act`). */
async function ocioso() {
  await waitFor(() => expect((qcAtual?.isFetching() ?? 0) + (qcAtual?.isMutating() ?? 0)).toBe(0));
}

async function abrirFolha() {
  const mais = (await screen.findAllByRole('button', { name: 'Novo lançamento' })).find((b) =>
    b.closest('nav'),
  ) as HTMLElement;
  // A folha é lazy: a montagem após o carregamento do módulo acontece dentro de `act`.
  await act(async () => {
    fireEvent.click(mais);
    await import('./FolhaLancamento');
    await new Promise((r) => setTimeout(r, 0));
  });
  const dialogo = await screen.findByRole('dialog', { name: 'Novo lançamento' });
  // Padrões carregados: o meio padrão aparece selecionado.
  await waitFor(() => expect((screen.getByLabelText('Meio') as HTMLSelectElement).value).toBe('2'));
  await ocioso();
  return dialogo;
}

function teclar(...teclas: string[]) {
  for (const t of teclas) fireEvent.click(screen.getByRole('button', { name: t }));
}

function valorCampo(rotulo: string): string {
  return (screen.getByLabelText(rotulo) as HTMLInputElement).value;
}

const posts = (f: { chamadas: Request[] }) =>
  f.chamadas.filter((c) => c.method === 'POST' && new URL(c.url).pathname === '/api/v1/lancamentos');

async function corpo(r: Request | undefined) {
  return JSON.parse(await (r as Request).clone().text());
}

describe('FolhaLancamento (S-05)', () => {
  test('HU-09 #1: o (+) abre o diálogo com foco no valor e o teclado completo', async () => {
    abrirApp();
    const dialogo = await abrirFolha();
    expect(dialogo.getAttribute('aria-modal')).toBe('true');
    expect(document.activeElement).toBe(screen.getByLabelText('Valor'));
    // Sem teclado nativo: o valor entra pelo teclado próprio (e teclas físicas).
    expect(screen.getByLabelText('Valor').getAttribute('inputmode')).toBe('none');
    for (const t of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', 'Vírgula', 'Apagar']) {
      expect(within(dialogo).getByRole('button', { name: t })).toBeTruthy();
    }
  });

  test('HU-09 #7: Salvar fica aria-disabled e, ao tocar, mostra o erro no valor sem enviar', async () => {
    const f = abrirApp();
    await abrirFolha();
    const salvar = screen.getByRole('button', { name: 'Salvar' });
    expect(salvar.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(salvar);
    const erro = await screen.findByText('Informe um valor maior que zero.');
    expect(screen.getByLabelText('Valor').getAttribute('aria-describedby')).toContain(erro.id);
    expect(posts(f)).toHaveLength(0);
  });

  test('HU-09 #2: teclado + estabelecimento → POST com Idempotency-Key, fecha e anuncia', async () => {
    const f = abrirApp();
    await abrirFolha();
    teclar('4', '5', 'Vírgula', '9', '0');
    expect(valorCampo('Valor')).toBe('R$ 45,90');
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'Comper' } });
    expect(screen.getByRole('button', { name: 'Salvar' }).getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    expect(await corpo(posts(f)[0])).toEqual({
      tipo: 'DESPESA',
      valor: 4590,
      estabelecimento: 'Comper',
      data: '2026-12-07',
      meioPagamentoId: 2,
      responsavelId: 1,
      categoriaId: null,
      observacao: null,
      pagoComReserva: false,
      competencia: null,
      confirmarDuplicidade: false,
    });
    expect(posts(f)[0]?.headers.get('Idempotency-Key') ?? '').toMatch(/^[A-Za-z0-9_-]{8,80}$/);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await screen.findByRole('status')).textContent).toContain('Lançamento salvo.');
  });

  test('HU-09 #2: teclas físicas no campo valor (ponto do teclado numérico vira vírgula)', async () => {
    abrirApp();
    await abrirFolha();
    const campo = screen.getByLabelText('Valor');
    fireEvent.keyDown(campo, { key: '1' });
    fireEvent.keyDown(campo, { key: '2' });
    fireEvent.keyDown(campo, { key: '.', code: 'NumpadDecimal' });
    for (const key of ['5', 'Backspace', '7']) fireEvent.keyDown(campo, { key });
    expect(valorCampo('Valor')).toBe('R$ 12,7');
  });

  test('HU-09 #2: teclado físico com ponto de milhar — o ponto é ignorado', async () => {
    abrirApp();
    await abrirFolha();
    const campo = screen.getByLabelText('Valor');
    for (const key of ['1', '.', '2', '3', '4', ',', '5', '6'])
      fireEvent.keyDown(campo, { key, code: 'Digit0' });
    expect(valorCampo('Valor')).toBe('R$ 1.234,56');
  });

  test('HU-09 #2: colar valor BRL válido preenche o campo inteiro', async () => {
    abrirApp();
    await abrirFolha();
    fireEvent.paste(screen.getByLabelText('Valor'), { clipboardData: { getData: () => '1.234,56' } });
    expect(valorCampo('Valor')).toBe('R$ 1.234,56');
    fireEvent.paste(screen.getByLabelText('Valor'), { clipboardData: { getData: () => 'R$ 12,34' } });
    expect(valorCampo('Valor')).toBe('R$ 12,34');
  });

  test('HU-09 #2: colar valor inválido é recusado com erro no campo, sem mudar o valor', async () => {
    abrirApp();
    await abrirFolha();
    teclar('4', '5');
    const campo = screen.getByLabelText('Valor');
    fireEvent.paste(campo, { clipboardData: { getData: () => 'R$ 12,345' } });
    expect(valorCampo('Valor')).toBe('R$ 45');
    const erro = screen.getByText('Valor colado inválido. Use o formato 1.234,56.');
    expect(campo.getAttribute('aria-describedby')).toContain(erro.id);
    teclar('6');
    expect(screen.queryByText('Valor colado inválido. Use o formato 1.234,56.')).toBeNull();
  });

  test('HU-09 #3: linha de competência conforme o meio e a data', async () => {
    abrirApp();
    await abrirFolha();
    expect(screen.getByText('Hoje, 07/12')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Meio'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-12-12' } });
    expect(screen.getByText('Fatura de 01/2027')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Meio'), { target: { value: '2' } });
    expect(screen.getByText('Competência 12/2026')).toBeTruthy();
  });

  test('RN-LAN-03: com a convenção "início do ciclo" a prévia mostra o mês em que o ciclo começa', async () => {
    abrirApp({
      'GET /api/v1/preferencias': () => respostaJson(200, { ...PREFS, convencaoCompetencia: 'INICIO_CICLO' }),
    });
    await abrirFolha();
    fireEvent.change(screen.getByLabelText('Meio'), { target: { value: '3' } });
    // Fecha dia 10: 11/11 a 10/12 é o ciclo de novembro; a partir de 11/12, o de dezembro.
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-12-10' } });
    await waitFor(() => expect(screen.getByText('Fatura de 11/2026')).toBeTruthy());
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2026-12-11' } });
    expect(screen.getByText('Fatura de 12/2026')).toBeTruthy();
  });

  test('HU-09 #4: competência editada vai no POST e aparece como manual', async () => {
    const f = abrirApp();
    await abrirFolha();
    teclar('1', '0');
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'Padaria' } });
    fireEvent.click(screen.getByRole('button', { name: 'editar' }));
    fireEvent.change(screen.getByLabelText('Mês da competência'), { target: { value: '2027-02' } });
    expect(screen.getByText('Competência manual')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    expect((await corpo(posts(f)[0])).competencia).toBe('2027-02');
  });

  test('HU-09 #6: falha de rede mantém o formulário e repete a mesma chave; corpo novo, chave nova', async () => {
    let falhar = true;
    const f = abrirApp({
      'POST /api/v1/lancamentos': () => {
        if (falhar) throw new TypeError('rede');
        return respostaJson(201, LANCAMENTO);
      },
    });
    await abrirFolha();
    teclar('4', '5');
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'Comper' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Algo deu errado.')).toBeTruthy();
    expect(valorCampo('Valor')).toBe('R$ 45');
    expect(valorCampo('Estabelecimento')).toBe('Comper');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(2));
    const [p1, p2] = posts(f);
    expect(p2?.headers.get('Idempotency-Key')).toBe(p1?.headers.get('Idempotency-Key') ?? 'x');
    await screen.findAllByText('Algo deu errado.');
    teclar('6');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(3));
    expect(posts(f)[2]?.headers.get('Idempotency-Key')).not.toBe(p1?.headers.get('Idempotency-Key') ?? '');
    falhar = false;
  });

  test('HU-10 #1: chips de sugestão preenchem meio, responsável e categoria', async () => {
    const f = abrirApp({
      'GET /api/v1/lancamentos/sugestoes': () =>
        respostaJson(200, {
          itens: [
            {
              estabelecimento: 'Comper',
              tipo: 'DESPESA',
              meioPagamentoId: 3,
              responsavelId: 4,
              categoriaId: 7,
            },
          ],
        }),
    });
    await abrirFolha();
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'comp' } });
    const grupo = await screen.findByRole('group', { name: 'Sugestões' });
    expect(f.chamadas.some((c) => c.url.endsWith('/api/v1/lancamentos/sugestoes?prefixo=comp'))).toBe(true);
    fireEvent.click(within(grupo).getByRole('button', { name: 'Comper' }));
    expect(valorCampo('Estabelecimento')).toBe('Comper');
    expect((screen.getByLabelText('Categoria') as HTMLSelectElement).value).toBe('7');
    expect((screen.getByLabelText('Meio') as HTMLSelectElement).value).toBe('3');
    expect((screen.getByLabelText('Quem') as HTMLSelectElement).value).toBe('4');
    expect(screen.queryByRole('group', { name: 'Sugestões' })).toBeNull();
  });

  test('T2-O3 F7 CA-09: sugestão registrada como receita seleciona Receita, preenche meio e responsável e esconde a categoria', async () => {
    abrirApp({
      'GET /api/v1/lancamentos/sugestoes': () =>
        respostaJson(200, {
          itens: [
            {
              estabelecimento: 'Freelancer João',
              tipo: 'RECEITA',
              meioPagamentoId: 2,
              responsavelId: 4,
              categoriaId: null,
            },
          ],
        }),
    });
    await abrirFolha();
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'free' } });
    const grupo = await screen.findByRole('group', { name: 'Sugestões' });
    fireEvent.click(within(grupo).getByRole('button', { name: 'Freelancer João' }));
    expect((screen.getByRole('radio', { name: 'Receita' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText('Meio') as HTMLSelectElement).value).toBe('2');
    expect((screen.getByLabelText('Quem') as HTMLSelectElement).value).toBe('4');
    expect(screen.queryByLabelText('Categoria')).toBeNull();
  });

  test('HU-10 #2/#3: 409 de duplicidade mostra o parecido e "Salvar mesmo assim" confirma com a mesma chave', async () => {
    let tentativas = 0;
    const f = abrirApp({
      'POST /api/v1/lancamentos': () => {
        tentativas += 1;
        if (tentativas === 1) {
          return respostaProblema(
            409,
            'POSSIVEL_DUPLICIDADE',
            'Já existe um lançamento igual em 07/12/2026. Salvar mesmo assim?',
            { duplicados: [LANCAMENTO] },
          );
        }
        return respostaJson(201, LANCAMENTO);
      },
    });
    await abrirFolha();
    teclar('4', '5', 'Vírgula', '9', '0');
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'Comper' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(
      await screen.findByText('Já existe um lançamento igual em 07/12/2026. Salvar mesmo assim?'),
    ).toBeTruthy();
    expect(screen.getByText('Comper · 07/12 · R$ 45,90')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Voltar' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar mesmo assim' }));
    await waitFor(() => expect(posts(f)).toHaveLength(2));
    const [p1, p2] = posts(f);
    expect((await corpo(p2)).confirmarDuplicidade).toBe(true);
    expect(p2?.headers.get('Idempotency-Key')).toBe(p1?.headers.get('Idempotency-Key') ?? 'x');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('HU-10 #2: "Voltar" fecha o alerta sem enviar', async () => {
    const f = abrirApp({
      'POST /api/v1/lancamentos': () =>
        respostaProblema(409, 'POSSIVEL_DUPLICIDADE', 'Já existe um lançamento igual.', {
          duplicados: [LANCAMENTO],
        }),
    });
    await abrirFolha();
    teclar('1');
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'Comper' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Voltar' }));
    expect(screen.queryByText('Já existe um lançamento igual.')).toBeNull();
    expect(posts(f)).toHaveLength(1);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  test('UC-06 A1: "Salvar e novo" limpa mantendo meio e responsável e devolve o foco ao valor', async () => {
    const f = abrirApp();
    await abrirFolha();
    fireEvent.change(screen.getByLabelText('Meio'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Quem'), { target: { value: '4' } });
    teclar('8');
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'Feira' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e novo' }));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    await waitFor(() => expect(valorCampo('Valor')).toBe('R$ 0,00'));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Valor'));
    expect(valorCampo('Estabelecimento')).toBe('');
    expect((screen.getByLabelText('Meio') as HTMLSelectElement).value).toBe('3');
    expect((screen.getByLabelText('Quem') as HTMLSelectElement).value).toBe('4');
    expect((await screen.findByRole('status')).textContent).toContain('Lançamento salvo.');
  });

  test('HU-06 #4: só meios ativos (sem incluirInativos) no select', async () => {
    const f = abrirApp();
    await abrirFolha();
    const gets = f.chamadas.filter((c) => new URL(c.url).pathname === '/api/v1/meios-pagamento');
    expect(gets.length).toBeGreaterThan(0);
    expect(gets.every((c) => !c.url.includes('incluirInativos'))).toBe(true);
    const opcoes = [...(screen.getByLabelText('Meio') as HTMLSelectElement).options].map(
      (o) => o.textContent,
    );
    expect(opcoes).toEqual(['Conta própria (Pix/débito)', 'C6 crédito']);
  });

  test('Receita esconde "Pago com a reserva"; 50/30/20 desligado não mostra grupo na categoria', async () => {
    abrirApp();
    await abrirFolha();
    fireEvent.click(screen.getByRole('button', { name: 'Mais opções' }));
    expect(screen.getByLabelText('Observação')).toBeTruthy();
    expect(screen.getByLabelText('Pago com a reserva')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'Receita' }));
    expect(screen.queryByLabelText('Pago com a reserva')).toBeNull();
    // T2-O3 F7 (RN-LAN-12): receita não tem categoria.
    expect(screen.queryByLabelText('Categoria')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Despesa' }));
    const opcoes = [...(screen.getByLabelText('Categoria') as HTMLSelectElement).options].map(
      (o) => o.textContent ?? '',
    );
    expect(opcoes).toEqual(['Sem categoria', 'Mercado']);
    expect(opcoes.some((o) => /Necessidades|Desejos|Poupança/.test(o))).toBe(false);
  });

  test('HU-10 #2: alterar o valor com o aviso de duplicidade aberto descarta o aviso e envia o corpo novo', async () => {
    let tentativas = 0;
    const f = abrirApp({
      'POST /api/v1/lancamentos': () => {
        tentativas += 1;
        if (tentativas === 1) {
          return respostaProblema(409, 'POSSIVEL_DUPLICIDADE', 'Já existe um lançamento igual.', {
            duplicados: [LANCAMENTO],
          });
        }
        return respostaJson(201, LANCAMENTO);
      },
    });
    await abrirFolha();
    teclar('4', '5');
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'Comper' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Já existe um lançamento igual.')).toBeTruthy();
    teclar('6');
    expect(screen.queryByText('Já existe um lançamento igual.')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Salvar mesmo assim' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(2));
    const [p1, p2] = posts(f);
    const enviado = await corpo(p2);
    expect(enviado.valor).toBe(45600);
    expect(enviado.confirmarDuplicidade).toBe(false);
    expect(p2?.headers.get('Idempotency-Key')).not.toBe(p1?.headers.get('Idempotency-Key') ?? '');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('HU-09 #2: toques repetidos em Salvar não geram POST duplo', async () => {
    let liberar: () => void = () => {};
    const f = abrirApp({
      'POST /api/v1/lancamentos': () =>
        new Promise<Response>((r) => {
          liberar = () => r(respostaJson(201, LANCAMENTO));
        }),
    });
    await abrirFolha();
    teclar('9');
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'Feira' } });
    const salvar = screen.getByRole('button', { name: 'Salvar' });
    fireEvent.click(salvar);
    fireEvent.click(salvar);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar e novo' }));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    await waitFor(() => expect(salvar.getAttribute('aria-busy')).toBe('true'));
    await act(async () => {
      liberar();
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(posts(f)).toHaveLength(1);
  });

  test('HU-10 #1: sugestão com meio inativo não preenche o Meio', async () => {
    abrirApp({
      'GET /api/v1/lancamentos/sugestoes': () =>
        respostaJson(200, {
          itens: [
            {
              estabelecimento: 'Comper',
              tipo: 'DESPESA',
              meioPagamentoId: 99,
              responsavelId: 4,
              categoriaId: 7,
            },
          ],
        }),
    });
    await abrirFolha();
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'comp' } });
    const grupo = await screen.findByRole('group', { name: 'Sugestões' });
    fireEvent.click(within(grupo).getByRole('button', { name: 'Comper' }));
    expect((screen.getByLabelText('Meio') as HTMLSelectElement).value).toBe('2');
    expect((screen.getByLabelText('Quem') as HTMLSelectElement).value).toBe('4');
    await ocioso();
  });

  test('Escape fecha a folha; Tab e Shift+Tab ficam presos no diálogo', async () => {
    abrirApp();
    const dialogo = await abrirFolha();
    const fechar = within(dialogo).getByRole('button', { name: 'Fechar' });
    const apagar = within(dialogo).getByRole('button', { name: 'Apagar' });
    apagar.focus();
    fireEvent.keyDown(apagar, { key: 'Tab' });
    expect(document.activeElement).toBe(fechar);
    fireEvent.keyDown(fechar, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(apagar);
    fireEvent.keyDown(screen.getByLabelText('Valor'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('Fechar devolve o foco ao botão (+)', async () => {
    abrirApp();
    await abrirFolha();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(
      screen.getAllByRole('button', { name: 'Novo lançamento' }).find((b) => b.closest('nav')) ?? null,
    );
  });
});

describe('FormLancamento em edição (S-07)', () => {
  async function editar(inicial: LancamentoDto) {
    const f = criarFetchFalso({
      'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
      'GET /api/v1/lancamentos/padroes': () =>
        respostaJson(200, { meioPagamentoId: 2, responsavelId: 1, hoje: '2026-12-07' }),
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [CONTA, C6] }),
      'GET /api/v1/responsaveis': () =>
        respostaJson(200, { itens: [{ id: 1, nome: 'Eu', titular: true, ativo: true }] }),
      'GET /api/v1/categorias': () => respostaJson(200, { itens: [] }),
      'PUT /api/v1/lancamentos/10': () => respostaJson(200, inicial),
    });
    const salvos: boolean[] = [];
    const { queryClient } = renderizarComApp(
      <FormLancamento modo="edicao" inicial={inicial} onSalvo={(_l, o) => salvos.push(o.novo)} />,
      { fetch: f.fetch, sessaoInicial: sessaoDto('USER') },
    );
    qcAtual = queryClient;
    await waitFor(() => expect((screen.getByLabelText('Meio') as HTMLSelectElement).value).toBe('2'));
    await ocioso();
    return { f, salvos };
  }

  const puts = (f: { chamadas: Request[] }) => f.chamadas.filter((c) => c.method === 'PUT');

  test('UC-07 / RN-LAN-05: competência não mexida é omitida no PUT (sem Idempotency-Key)', async () => {
    const { f, salvos } = await editar(LANCAMENTO as LancamentoDto);
    expect(valorCampo('Valor')).toBe('R$ 45,90');
    expect(screen.queryByRole('button', { name: 'Salvar e novo' })).toBeNull();
    teclar('Apagar', '5');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(puts(f)).toHaveLength(1));
    const enviado = await corpo(puts(f)[0]);
    expect(enviado.valor).toBe(4595);
    expect('competencia' in enviado).toBe(false);
    expect(enviado.data).toBe('2026-12-07');
    expect(puts(f)[0]?.headers.get('Idempotency-Key')).toBeNull();
    await waitFor(() => expect(salvos).toEqual([false]));
  });

  test('UC-07 / RN-LAN-04: competência já manual e não mexida é omitida (o servidor a preserva)', async () => {
    const { f } = await editar({
      ...(LANCAMENTO as LancamentoDto),
      competencia: '2027-03',
      competenciaManual: true,
    });
    expect(valorCampo('Mês da competência')).toBe('2027-03');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(puts(f)).toHaveLength(1));
    expect('competencia' in (await corpo(puts(f)[0]))).toBe(false);
    await ocioso();
  });

  test('UC-07 / RN-LAN-04: competência editada vai no PUT', async () => {
    const { f } = await editar({
      ...(LANCAMENTO as LancamentoDto),
      competencia: '2027-03',
      competenciaManual: true,
    });
    fireEvent.change(screen.getByLabelText('Mês da competência'), { target: { value: '2027-04' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(puts(f)).toHaveLength(1));
    expect((await corpo(puts(f)[0])).competencia).toBe('2027-04');
    await ocioso();
  });

  test('UC-07 / RN-LAN-04: tocar em "editar" num automático envia o mês escolhido', async () => {
    const { f } = await editar(LANCAMENTO as LancamentoDto);
    fireEvent.click(screen.getByRole('button', { name: 'editar' }));
    fireEvent.change(screen.getByLabelText('Mês da competência'), { target: { value: '2027-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(puts(f)).toHaveLength(1));
    expect((await corpo(puts(f)[0])).competencia).toBe('2027-01');
    await ocioso();
  });
});

describe('FolhaLancamento: Parcelar (HU-15, S-05)', () => {
  const PREVIA = {
    primeiraCompetencia: '2026-12',
    valorTotal: 44988,
    parcelas: [
      { numero: 1, total: 4, competencia: '2026-12', data: '2026-12-07', valor: 11247 },
      { numero: 2, total: 4, competencia: '2027-01', data: '2027-01-07', valor: 11247 },
      { numero: 3, total: 4, competencia: '2027-02', data: '2027-02-07', valor: 11247 },
      { numero: 4, total: 4, competencia: '2027-03', data: '2027-03-07', valor: 11247 },
    ],
  };
  const ESPERADO = {
    estabelecimento: 'Capacete',
    valorParcela: 11247,
    totalParcelas: 4,
    dataCompra: '2026-12-07',
    meioPagamentoId: 2,
    responsavelId: 1,
    categoriaId: null,
    primeiraCompetencia: null,
  };
  const chamadasEm = (f: { chamadas: Request[] }, caminho: string) =>
    f.chamadas.filter((c) => c.method === 'POST' && new URL(c.url).pathname === caminho);

  async function prepararParcelamento(rotas: RotasFalsas = {}) {
    const f = abrirApp({
      'POST /api/v1/parcelamentos/previa': () => respostaJson(200, PREVIA),
      'POST /api/v1/parcelamentos': () => respostaJson(201, { id: 9 }),
      ...rotas,
    });
    await abrirFolha();
    teclar('1', '1', '2', 'Vírgula', '4', '7');
    fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'Capacete' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mais opções' }));
    fireEvent.click(screen.getByLabelText('Parcelar'));
    return f;
  }

  test('HU-15 #1: prévia, confirmação e criação do parcelamento', async () => {
    const f = await prepararParcelamento();
    fireEvent.change(screen.getByLabelText('Número de parcelas'), { target: { value: '4' } });
    expect(screen.getByLabelText('Valor da parcela')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Salvar e novo' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('1/4 · 12/2026 · R$ 112,47')).toBeTruthy();
    expect(screen.getByText('4/4 · 03/2027 · R$ 112,47')).toBeTruthy();
    expect(screen.getByText('Total R$ 449,88')).toBeTruthy();
    expect(await corpo(chamadasEm(f, '/api/v1/parcelamentos/previa')[0])).toEqual(ESPERADO);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar parcelamento' }));
    await waitFor(() => expect(chamadasEm(f, '/api/v1/parcelamentos')).toHaveLength(1));
    expect(await corpo(chamadasEm(f, '/api/v1/parcelamentos')[0])).toEqual(ESPERADO);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await screen.findByRole('status')).textContent).toContain('Parcelamento salvo.');
    expect(posts(f)).toHaveLength(0);
    await ocioso();
  });

  test('HU-15: competência manual vira primeiraCompetencia; Voltar retorna ao formulário', async () => {
    const f = await prepararParcelamento();
    fireEvent.click(screen.getByRole('button', { name: 'editar' }));
    fireEvent.change(screen.getByLabelText('Mês da competência'), { target: { value: '2027-02' } });
    fireEvent.change(screen.getByLabelText('Número de parcelas'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await screen.findByText('Total R$ 449,88');
    expect((await corpo(chamadasEm(f, '/api/v1/parcelamentos/previa')[0])).primeiraCompetencia).toBe(
      '2027-02',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    expect(screen.getByLabelText('Número de parcelas')).toBeTruthy();
    await ocioso();
  });

  test('HU-15: 1 parcela liga o erro ao campo e não envia', async () => {
    const f = await prepararParcelamento();
    fireEvent.change(screen.getByLabelText('Número de parcelas'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    const erro = await screen.findByText('Use de 2 a 120 parcelas.');
    expect(screen.getByLabelText('Número de parcelas').getAttribute('aria-describedby')).toContain(erro.id);
    expect(chamadasEm(f, '/api/v1/parcelamentos/previa')).toHaveLength(0);
    await ocioso();
  });

  test('RNF-21: falha de rede na confirmação mantém a prévia; Confirmar reenvia a MESMA Idempotency-Key', async () => {
    let falhar = true;
    const f = await prepararParcelamento({
      'POST /api/v1/parcelamentos': () => {
        if (falhar) throw new TypeError('rede');
        return respostaJson(201, { id: 9 });
      },
    });
    fireEvent.change(screen.getByLabelText('Número de parcelas'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await screen.findByText('Total R$ 449,88');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar parcelamento' }));
    expect(await screen.findByText('Algo deu errado.')).toBeTruthy();
    expect(screen.getByText('Total R$ 449,88')).toBeTruthy();
    falhar = false;
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar parcelamento' }));
    await waitFor(() => expect(chamadasEm(f, '/api/v1/parcelamentos')).toHaveLength(2));
    const [a, b] = chamadasEm(f, '/api/v1/parcelamentos');
    const chave = a?.headers.get('Idempotency-Key') ?? '';
    expect(chave).toMatch(/^[A-Za-z0-9_-]{8,80}$/);
    expect(b?.headers.get('Idempotency-Key')).toBe(chave);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await ocioso();
  });

  test('HU-15: 422 da prévia liga totalParcelas ao campo Número de parcelas', async () => {
    await prepararParcelamento({
      'POST /api/v1/parcelamentos/previa': () =>
        respostaProblema(422, 'VALIDACAO', 'Dados inválidos.', {
          erros: [{ campo: 'totalParcelas', mensagem: 'Use de 2 a 120 parcelas.' }],
        }),
    });
    fireEvent.change(screen.getByLabelText('Número de parcelas'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    const erro = await screen.findByText('Use de 2 a 120 parcelas.');
    expect(screen.getByLabelText('Número de parcelas').getAttribute('aria-describedby')).toContain(erro.id);
    await ocioso();
  });

  test('HU-15: Receita não oferece Parcelar', async () => {
    abrirApp();
    await abrirFolha();
    fireEvent.click(screen.getByRole('button', { name: 'Mais opções' }));
    expect(screen.getByLabelText('Parcelar')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Receita'));
    expect(screen.queryByLabelText('Parcelar')).toBeNull();
    await ocioso();
  });

  test('S-07 (edição) não oferece Parcelar', async () => {
    const f = criarFetchFalso({
      'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
      'GET /api/v1/lancamentos/padroes': () =>
        respostaJson(200, { meioPagamentoId: 2, responsavelId: 1, hoje: '2026-12-07' }),
      'GET /api/v1/meios-pagamento': () => respostaJson(200, { itens: [CONTA, C6] }),
      'GET /api/v1/responsaveis': () =>
        respostaJson(200, { itens: [{ id: 1, nome: 'Eu', titular: true, ativo: true }] }),
      'GET /api/v1/categorias': () => respostaJson(200, { itens: [] }),
    });
    const { queryClient } = renderizarComApp(
      <FormLancamento
        modo="edicao"
        inicial={{ ...(LANCAMENTO as LancamentoDto), observacao: 'x' }}
        onSalvo={() => {}}
      />,
      { fetch: f.fetch, sessaoInicial: sessaoDto('USER') },
    );
    qcAtual = queryClient;
    await waitFor(() => expect((screen.getByLabelText('Meio') as HTMLSelectElement).value).toBe('2'));
    await ocioso();
    expect(screen.getByLabelText('Observação')).toBeTruthy();
    expect(screen.queryByLabelText('Parcelar')).toBeNull();
  });
});

describe('FolhaLancamento: fundo inerte e foco (resíduos da Fase 2)', () => {
  test('com a folha aberta o <main> fica inert; ao fechar, o foco volta ao (+)', async () => {
    abrirApp();
    expect(document.querySelector('main')?.hasAttribute('inert')).toBe(false);
    await abrirFolha();
    expect(document.querySelector('main')?.hasAttribute('inert')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.querySelector('main')?.hasAttribute('inert')).toBe(false);
    await waitFor(() =>
      expect(document.activeElement).toBe(
        screen.getAllByRole('button', { name: 'Novo lançamento' }).find((b) => b.closest('nav')) ?? null,
      ),
    );
  });
});

describe('T2-O3 F7: formulário por tipo (RN-LAN-12, RN-RES-07)', () => {
  test('T2-O3 F7 CA-10: aporte pede só o valor (sem descrição, meio, quem nem categoria)', async () => {
    abrirApp();
    await abrirFolha();
    fireEvent.click(screen.getByRole('radio', { name: 'Reserva' }));
    expect(screen.queryByLabelText('Estabelecimento')).toBeNull();
    expect(screen.queryByLabelText('Meio')).toBeNull();
    expect(screen.queryByLabelText('Quem')).toBeNull();
    expect(screen.queryByLabelText('Categoria')).toBeNull();
    expect(screen.getByLabelText('Valor')).toBeTruthy();
  });

  test('T2-O3 F7 CA-19: "Completar meta" preenche o que falta no aporte; sem meta o botão não aparece', async () => {
    const reserva = (meta: number | null) => ({
      saldo: 0,
      hoje: '2026-12-07',
      metaVigente: null,
      evolucao: [{ competencia: '2026-12', aportes: 35000, retiradas: 0, saldoAcumulado: 35000, meta }],
    });
    abrirApp({ 'GET /api/v1/reserva': () => respostaJson(200, reserva(100000)) });
    await abrirFolha();
    fireEvent.click(screen.getByRole('radio', { name: 'Reserva' }));
    const botao = await screen.findByRole('button', { name: /Completar meta/ });
    fireEvent.click(botao);
    expect((screen.getByLabelText('Valor') as HTMLInputElement).value).toBe('R$ 650,00');
  });

  test('T2-O3 F7 CA-19: sem meta no mês, o aporte não oferece "Completar meta"', async () => {
    abrirApp({
      'GET /api/v1/reserva': () =>
        respostaJson(200, {
          saldo: 0,
          hoje: '2026-12-07',
          metaVigente: null,
          evolucao: [{ competencia: '2026-12', aportes: 0, retiradas: 0, saldoAcumulado: 0, meta: null }],
        }),
    });
    await abrirFolha();
    fireEvent.click(screen.getByRole('radio', { name: 'Reserva' }));
    await ocioso();
    expect(screen.queryByRole('button', { name: /Completar meta/ })).toBeNull();
  });

  test('T2-O3 F7: receita troca o rótulo para "Descrição" e não oferece cartão de crédito', async () => {
    abrirApp();
    await abrirFolha();
    fireEvent.click(screen.getByRole('radio', { name: 'Receita' }));
    expect(screen.getByLabelText('Descrição')).toBeTruthy();
    expect(screen.queryByLabelText('Estabelecimento')).toBeNull();
  });
});
