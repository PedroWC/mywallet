import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  criarFetchFalso,
  type RotasFalsas,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

const PREFS = {
  toleranciaDias: 3,
  fuso: 'America/Campo_Grande',
  modoOrcamento: false,
  incluirTerceirosNoSaldo: true,
  usarLlm: false,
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
  renderizarComApp(undefined, { rota: '/mes', fetch: f.fetch, sessaoInicial: sessaoDto('USER') });
  return f;
}

async function abrirFolha() {
  fireEvent.click(await screen.findByRole('button', { name: 'Novo lançamento' }));
  const dialogo = await screen.findByRole('dialog', { name: 'Novo lançamento' });
  // Padrões carregados: o meio padrão aparece selecionado.
  await waitFor(() => expect((screen.getByLabelText('Meio') as HTMLSelectElement).value).toBe('2'));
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
    expect(screen.getByLabelText('Valor').getAttribute('inputmode')).toBe('decimal');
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

  test('HU-09 #2: teclas físicas no campo valor', async () => {
    abrirApp();
    await abrirFolha();
    const campo = screen.getByLabelText('Valor');
    for (const key of ['1', '2', '.', '5', 'Backspace', '7']) fireEvent.keyDown(campo, { key });
    expect(valorCampo('Valor')).toBe('R$ 12,7');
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
    const opcoes = [...(screen.getByLabelText('Categoria') as HTMLSelectElement).options].map(
      (o) => o.textContent ?? '',
    );
    expect(opcoes).toEqual(['Sem categoria', 'Mercado']);
    expect(opcoes.some((o) => /Necessidades|Desejos|Poupança/.test(o))).toBe(false);
  });

  test('Fechar devolve o foco ao botão (+)', async () => {
    abrirApp();
    await abrirFolha();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Novo lançamento' }));
  });
});
