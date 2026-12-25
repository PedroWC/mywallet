import { describe, expect, test } from 'bun:test';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import {
  criarFetchFalso,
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
  convencaoCompetencia: 'FIM_CICLO',
  tetoPorCategoria: false,
  pctNecessidades: 50,
  pctDesejos: 30,
  pctPoupanca: 20,
  lembrarFaturas: false,
  lembrarFixos: false,
};
const prefsFalsas = {
  'GET /api/v1/eu/plano': () => respostaJson(200, { funcionalidades: {} }),
  'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
  'GET /api/v1/tokens-api': () => respostaJson(200, { itens: [] }),
  'GET /api/v1/auth/sessoes': () => respostaJson(200, { itens: [] }),
};

/** Espera o formulário de preferências montar (a consulta resolve dentro do `waitFor`, sem avisos de act). */
const aguardarPreferencias = () => screen.findByLabelText('Tolerância de dias na conferência');
const aguardarSenha = () => screen.findByLabelText('Senha atual');
const aguardarIndice = () => screen.findByRole('button', { name: 'Sair' });

function preencher(atual: string, nova: string, confirmacao = nova) {
  fireEvent.change(screen.getByLabelText('Senha atual'), { target: { value: atual } });
  fireEvent.change(screen.getByLabelText('Nova senha'), { target: { value: nova } });
  fireEvent.change(screen.getByLabelText('Confirme a senha'), { target: { value: confirmacao } });
  fireEvent.click(screen.getByRole('button', { name: 'Trocar senha' }));
}

describe('Configurações: índice e subpáginas (T2-O5 UX-05)', () => {
  test('T2-O5 CA-K01: o índice lista as seis entradas, cada uma abre a sua subrota e o voltar leva ao índice', async () => {
    const f = criarFetchFalso(prefsFalsas);
    renderizarComApp(undefined, {
      rota: '/mais/configuracoes',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    await aguardarIndice();
    const esperado: Record<string, string> = {
      Preferências: '/mais/configuracoes/preferencias',
      'Meus dados': '/mais/configuracoes/meus-dados',
      Senha: '/mais/configuracoes/senha',
      Sessões: '/mais/configuracoes/sessoes',
      'Acesso para agentes': '/mais/configuracoes/agentes',
      'Importar planilha': '/mais/configuracoes/importar',
    };
    for (const [nome, href] of Object.entries(esperado)) {
      const link = screen.getByRole('link', { name: new RegExp(`^${nome}`) });
      expect(link.getAttribute('href')).toBe(href);
    }
    fireEvent.click(screen.getByRole('link', { name: /^Senha/ }));
    await aguardarSenha();
    expect(screen.getByRole('heading', { level: 1, name: 'Senha' })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Voltar para Configurações' }));
    await aguardarIndice();
    expect(screen.getByRole('heading', { level: 1, name: 'Configurações' })).toBeTruthy();
  });
});

describe('PaginaConfiguracoes', () => {
  test('HU-02 #4: SENHA_ATUAL_INCORRETA aparece ligada ao campo Senha atual', async () => {
    const f = criarFetchFalso({
      ...prefsFalsas,
      'PUT /api/v1/auth/senha': () =>
        respostaProblema(400, 'SENHA_ATUAL_INCORRETA', 'Senha atual incorreta.', {
          erros: [{ campo: 'senhaAtual', mensagem: 'Senha atual incorreta.' }],
        }),
    });
    renderizarComApp(undefined, {
      rota: '/mais/configuracoes/senha',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    await aguardarSenha();
    expect(screen.getByRole('heading', { name: 'Segurança' })).toBeTruthy();
    preencher('errada-errada', 'senha-bem-longa');
    const campo = screen.getByLabelText('Senha atual');
    const msg = await screen.findByText('Senha atual incorreta.');
    expect(campo.getAttribute('aria-describedby')).toBe(msg.id);
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    expect(f.chamadas.find((c) => c.method === 'PUT')?.headers.get('Authorization')).toBe('Bearer t1');
  });

  test('204 mostra a confirmação e limpa o formulário', async () => {
    const f = criarFetchFalso({ ...prefsFalsas, 'PUT /api/v1/auth/senha': () => respostaJson(204) });
    renderizarComApp(undefined, {
      rota: '/mais/configuracoes/senha',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    await aguardarSenha();
    expect(screen.getByRole('heading', { name: 'Segurança' })).toBeTruthy();
    preencher('atual-atual-1', 'senha-bem-longa');
    expect(await screen.findByText('Senha alterada. As outras sessões foram encerradas.')).toBeTruthy();
    expect((screen.getByLabelText('Senha atual') as HTMLInputElement).value).toBe('');
    expect(JSON.parse(await (f.chamadas.find((c) => c.method === 'PUT') as Request).text())).toEqual({
      senhaAtual: 'atual-atual-1',
      novaSenha: 'senha-bem-longa',
    });
  });

  test('nova senha curta não chama a API', async () => {
    const f = criarFetchFalso(prefsFalsas);
    renderizarComApp(undefined, {
      rota: '/mais/configuracoes/senha',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    await aguardarSenha();
    expect(screen.getByRole('heading', { name: 'Segurança' })).toBeTruthy();
    preencher('atual-atual-1', '123456789');
    expect(await screen.findByText('A senha precisa ter ao menos 10 caracteres.')).toBeTruthy();
    expect(f.chamadas.filter((c) => c.method !== 'GET')).toHaveLength(0);
  });

  test('Sair chama POST /auth/logout e vai para /entrar', async () => {
    const f = criarFetchFalso({ ...prefsFalsas, 'POST /api/v1/auth/logout': () => respostaJson(204) });
    renderizarComApp(undefined, {
      rota: '/mais/configuracoes',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    await aguardarIndice();
    fireEvent.click(await screen.findByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeTruthy();
    expect(f.chamadas.some((c) => c.method === 'POST' && c.url.endsWith('/api/v1/auth/logout'))).toBe(true);
  });

  test('Sair com logout falhando (rede fora) ainda limpa cache e vai para /entrar', async () => {
    const f = criarFetchFalso({
      ...prefsFalsas,
      'POST /api/v1/auth/logout': () => {
        throw new TypeError('rede fora');
      },
    });
    const { queryClient } = renderizarComApp(undefined, {
      rota: '/mais/configuracoes',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    queryClient.setQueryData(['dado-privado'], { x: 1 });
    await aguardarIndice();
    fireEvent.click(await screen.findByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('heading', { name: 'Entrar' })).toBeTruthy();
    expect(queryClient.getQueryData(['dado-privado'])).toBeUndefined();
  });

  test('Pendência Fase 1: 423 na troca de senha mostra contagem e desabilita o botão', async () => {
    const f = criarFetchFalso({
      ...prefsFalsas,
      'PUT /api/v1/auth/senha': () =>
        respostaProblema(423, 'LOGIN_BLOQUEADO_TEMPORARIAMENTE', 'x', { segundosRestantes: 900 }),
    });
    renderizarComApp(undefined, {
      rota: '/mais/configuracoes/senha',
      fetch: f.fetch,
      sessaoInicial: sessaoDto('USER'),
    });
    await aguardarSenha();
    expect(screen.getByRole('heading', { name: 'Segurança' })).toBeTruthy();
    preencher('atual-atual-1', 'senha-bem-longa');
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Muitas tentativas. Tente de novo em 15:00.',
    );
    expect((screen.getByRole('button', { name: 'Trocar senha' }) as HTMLButtonElement).disabled).toBe(true);
  });

  describe('Preferências (S-20)', () => {
    test('T2-O7 CA-F03: sem o modo 50/30/20 no plano, a tela não o menciona e as outras preferências seguem', async () => {
      const f = criarFetchFalso({
        ...prefsFalsas,
        'GET /api/v1/eu/plano': () => respostaJson(200, { funcionalidades: { modo503020: false } }),
      });
      renderizarComApp(undefined, {
        rota: '/mais/configuracoes/preferencias',
        fetch: f.fetch,
        sessaoInicial: sessaoDto('USER'),
      });
      await aguardarPreferencias();
      await waitFor(() => expect(f.chamadas.some((c) => c.url.endsWith('/eu/plano'))).toBe(true));
      expect(screen.queryByText(/50\/30\/20/)).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Orçamento' })).toBeNull();
    });

    test('preenche, salva com o corpo completo e confirma', async () => {
      const f = criarFetchFalso({
        'GET /api/v1/eu/plano': () => respostaJson(200, { funcionalidades: {} }),
        'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
        'GET /api/v1/tokens-api': () => respostaJson(200, { itens: [] }),
        'PUT /api/v1/preferencias': () => respostaJson(200, { ...PREFS, toleranciaDias: 5, usarLlm: true }),
      });
      renderizarComApp(undefined, {
        rota: '/mais/configuracoes/preferencias',
        fetch: f.fetch,
        sessaoInicial: sessaoDto('USER'),
      });
      await screen.findByRole('heading', { name: 'Preferências' });
      await waitFor(() =>
        expect((screen.getByLabelText('Tolerância de dias na conferência') as HTMLInputElement).value).toBe(
          '3',
        ),
      );
      expect((screen.getByLabelText('Fuso horário') as HTMLSelectElement).value).toBe('America/Campo_Grande');
      expect(
        (screen.getByLabelText('Incluir gastos de terceiros no saldo do mês') as HTMLInputElement).checked,
      ).toBe(true);
      fireEvent.change(screen.getByLabelText('Tolerância de dias na conferência'), {
        target: { value: '5' },
      });
      fireEvent.click(screen.getByLabelText('Usar IA para ler faturas difíceis'));
      // handleSubmit com resolver zod é assíncrono: o envio roda dentro de act.
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Salvar preferências' }));
      });
      expect(await screen.findByText('Preferências salvas.')).toBeTruthy();
      const put = f.chamadas.find((c) => c.method === 'PUT') as Request;
      expect(JSON.parse(await put.text())).toEqual({ ...PREFS, toleranciaDias: 5, usarLlm: true });
    });

    test('RN-LAN-03: a convenção de competência do cartão é escolhida e enviada no PUT', async () => {
      const f = criarFetchFalso({
        'GET /api/v1/eu/plano': () => respostaJson(200, { funcionalidades: {} }),
        'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
        'GET /api/v1/tokens-api': () => respostaJson(200, { itens: [] }),
        'PUT /api/v1/preferencias': () =>
          respostaJson(200, { ...PREFS, convencaoCompetencia: 'INICIO_CICLO' }),
      });
      renderizarComApp(undefined, {
        rota: '/mais/configuracoes/preferencias',
        fetch: f.fetch,
        sessaoInicial: sessaoDto('USER'),
      });
      const campo = (await screen.findByLabelText('Competência da fatura do cartão')) as HTMLSelectElement;
      await waitFor(() => expect(campo.value).toBe('FIM_CICLO'));
      fireEvent.change(campo, { target: { value: 'INICIO_CICLO' } });
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Salvar preferências' }));
      });
      expect(await screen.findByText('Preferências salvas.')).toBeTruthy();
      const put = f.chamadas.find((c) => c.method === 'PUT') as Request;
      expect(JSON.parse(await put.text())).toEqual({ ...PREFS, convencaoCompetencia: 'INICIO_CICLO' });
    });

    describe('lembretes de vencimento (RN-LEM-01)', () => {
      const LEMBRETES = { lembrarFaturas: false, lembrarFixos: true, lembretesDisponiveis: true };
      const abrir = (prefs: object) => {
        const f = criarFetchFalso({
          ...prefsFalsas,
          'GET /api/v1/preferencias': () => respostaJson(200, prefs),
          'PUT /api/v1/preferencias': () => respostaJson(200, prefs),
        });
        renderizarComApp(undefined, {
          rota: '/mais/configuracoes/preferencias',
          fetch: f.fetch,
          sessaoInicial: sessaoDto('USER'),
        });
        return f;
      };
      const caixa = (nome: string) => screen.getByRole('checkbox', { name: nome }) as HTMLInputElement;
      const salvarECorpo = async (f: ReturnType<typeof abrir>) => {
        await act(async () => {
          fireEvent.click(screen.getByRole('button', { name: 'Salvar preferências' }));
        });
        expect(await screen.findByText('Preferências salvas.')).toBeTruthy();
        return JSON.parse(await (f.chamadas.find((c) => c.method === 'PUT') as Request).text());
      };

      test('LEM CA-01: as duas caixas mostram o gravado, com a explicação, e salvar envia os dois campos', async () => {
        const f = abrir({ ...PREFS, ...LEMBRETES });
        const grupo = await screen.findByRole('group', { name: 'Lembretes por e-mail' });
        const ajuda = document.getElementById(grupo.getAttribute('aria-describedby') ?? '');
        expect(ajuda?.textContent).toBe('Avisamos 3 dias antes. O e-mail não mostra valores.');
        await waitFor(() => expect(caixa('Contas fixas').checked).toBe(true));
        expect(caixa('Faturas do cartão').checked).toBe(false);
        expect(caixa('Faturas do cartão').disabled).toBe(false);
        fireEvent.click(caixa('Faturas do cartão'));
        expect(await salvarECorpo(f)).toEqual({ ...PREFS, lembrarFaturas: true, lembrarFixos: true });
      });

      test('LEM CA-13: sem envio de e-mail as caixas ficam desativadas, com o motivo ligado a elas, e salvar não muda a escolha', async () => {
        const f = abrir({ ...PREFS, ...LEMBRETES, lembretesDisponiveis: false });
        await aguardarPreferencias();
        for (const nome of ['Faturas do cartão', 'Contas fixas']) {
          expect(caixa(nome).disabled).toBe(true);
          const motivo = document.getElementById(caixa(nome).getAttribute('aria-describedby') ?? '');
          expect(motivo?.textContent).toBe('Indisponível: este servidor ainda não envia e-mails.');
        }
        const corpo = await salvarECorpo(f);
        expect([corpo.lembrarFaturas ?? false, corpo.lembrarFixos ?? true]).toEqual([false, true]);
      });
    });

    test('TETO CA-01: "Teto por categoria" liga e desliga; ligado, leva às categorias', async () => {
      const f = criarFetchFalso({
        ...prefsFalsas,
        'PUT /api/v1/preferencias': async (req) => respostaJson(200, await req.json()),
      });
      renderizarComApp(undefined, {
        rota: '/mais/configuracoes/preferencias',
        fetch: f.fetch,
        sessaoInicial: sessaoDto('USER'),
      });
      const caixa = (await screen.findByLabelText('Teto por categoria')) as HTMLInputElement;
      expect(caixa.checked).toBe(false);
      expect(screen.queryByRole('link', { name: 'Definir tetos' })).toBeNull();
      fireEvent.click(caixa);
      expect(screen.getByRole('link', { name: 'Definir tetos' }).getAttribute('href')).toBe(
        '/mais/cadastros?aba=categorias',
      );
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Salvar preferências' }));
      });
      expect(await screen.findByText('Preferências salvas.')).toBeTruthy();
      const put = f.chamadas.find((c) => c.method === 'PUT') as Request;
      expect(JSON.parse(await put.clone().text())).toEqual({ ...PREFS, tetoPorCategoria: true });
    });

    test('salvar invalida os lançamentos (padrões com o "hoje" no fuso novo)', async () => {
      const f = criarFetchFalso({
        'GET /api/v1/eu/plano': () => respostaJson(200, { funcionalidades: {} }),
        'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
        'GET /api/v1/tokens-api': () => respostaJson(200, { itens: [] }),
        'PUT /api/v1/preferencias': () => respostaJson(200, { ...PREFS, fuso: 'America/Sao_Paulo' }),
      });
      const { queryClient } = renderizarComApp(undefined, {
        rota: '/mais/configuracoes/preferencias',
        fetch: f.fetch,
        sessaoInicial: sessaoDto('USER'),
      });
      await aguardarPreferencias();
      const padroes = ['lancamentos', 'padroes'];
      queryClient.setQueryData(padroes, { meioPagamentoId: 2, responsavelId: 1, hoje: '2026-12-07' });
      expect(queryClient.getQueryState(padroes)?.isInvalidated).toBe(false);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Salvar preferências' }));
      });
      expect(await screen.findByText('Preferências salvas.')).toBeTruthy();
      expect(queryClient.getQueryState(padroes)?.isInvalidated).toBe(true);
    });

    test('tolerância 11 mostra erro e não envia', async () => {
      const f = criarFetchFalso(prefsFalsas);
      renderizarComApp(undefined, {
        rota: '/mais/configuracoes/preferencias',
        fetch: f.fetch,
        sessaoInicial: sessaoDto('USER'),
      });
      await waitFor(() =>
        expect((screen.getByLabelText('Tolerância de dias na conferência') as HTMLInputElement).value).toBe(
          '3',
        ),
      );
      fireEvent.change(screen.getByLabelText('Tolerância de dias na conferência'), {
        target: { value: '11' },
      });
      // handleSubmit com resolver zod é assíncrono: o envio roda dentro de act.
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Salvar preferências' }));
      });
      expect(await screen.findByText('Use um valor entre 0 e 10.')).toBeTruthy();
      expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(false);
    });

    test('tolerância vazia mostra a mensagem em pt-BR e não envia', async () => {
      const f = criarFetchFalso(prefsFalsas);
      renderizarComApp(undefined, {
        rota: '/mais/configuracoes/preferencias',
        fetch: f.fetch,
        sessaoInicial: sessaoDto('USER'),
      });
      await waitFor(() =>
        expect((screen.getByLabelText('Tolerância de dias na conferência') as HTMLInputElement).value).toBe(
          '3',
        ),
      );
      fireEvent.change(screen.getByLabelText('Tolerância de dias na conferência'), { target: { value: '' } });
      // handleSubmit com resolver zod é assíncrono: o envio roda dentro de act.
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Salvar preferências' }));
      });
      expect(await screen.findByText('Use um valor entre 0 e 10.')).toBeTruthy();
      expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(false);
    });

    test('seção Orçamento mostra só o interruptor Modo 50/30/20', async () => {
      const f = criarFetchFalso(prefsFalsas);
      renderizarComApp(undefined, {
        rota: '/mais/configuracoes/preferencias',
        fetch: f.fetch,
        sessaoInicial: sessaoDto('USER'),
      });
      const orcamento = (await screen.findByRole('heading', { name: 'Orçamento' })).closest(
        'section',
      ) as HTMLElement;
      expect(orcamento.querySelectorAll('input')).toHaveLength(1);
      expect(orcamento.querySelector('input')?.getAttribute('type')).toBe('checkbox');
      expect(screen.getByLabelText('Modo 50/30/20')).toBeTruthy();
    });

    describe('Percentuais 50/30/20', () => {
      const LIGADO = { ...PREFS, modoOrcamento: true };
      const abrir = () => {
        const f = criarFetchFalso({
          'GET /api/v1/preferencias': () => respostaJson(200, LIGADO),
          'GET /api/v1/tokens-api': () => respostaJson(200, { itens: [] }),
          'PUT /api/v1/preferencias': () => respostaJson(200, LIGADO),
        });
        renderizarComApp(undefined, {
          rota: '/mais/configuracoes/preferencias',
          fetch: f.fetch,
          sessaoInicial: sessaoDto('USER'),
        });
        return f;
      };
      const salvar = async () => {
        await act(async () => {
          fireEvent.click(screen.getByRole('button', { name: 'Salvar preferências' }));
        });
      };

      test('HU-17 #5: soma 110 mostra erro ligado a Necessidades (%) e não envia; 30 envia', async () => {
        const f = abrir();
        const desejos = await screen.findByLabelText('Desejos (%)');
        expect(screen.getByText('Soma: 100%')).toBeTruthy();
        fireEvent.change(desejos, { target: { value: '40' } });
        expect(screen.getByText('Soma: 110%')).toBeTruthy();
        await salvar();
        const msg = await screen.findByText('Os percentuais precisam somar 100.');
        expect(screen.getByLabelText('Necessidades (%)').getAttribute('aria-describedby')).toBe(msg.id);
        expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(false);
        fireEvent.change(desejos, { target: { value: '30' } });
        await salvar();
        expect(await screen.findByText('Preferências salvas.')).toBeTruthy();
        const put = f.chamadas.find((c) => c.method === 'PUT') as Request;
        expect(JSON.parse(await put.text())).toEqual({
          ...PREFS,
          modoOrcamento: true,
          pctNecessidades: 50,
          pctDesejos: 30,
          pctPoupanca: 20,
        });
      });

      test('link Classificar categorias aponta para a aba Categorias', async () => {
        abrir();
        const link = await screen.findByRole('link', { name: 'Classificar categorias' });
        expect(link.getAttribute('href')).toBe('/mais/cadastros?aba=categorias');
      });

      test('RN-ORC-07: ligar, editar percentuais e desligar restaura os gravados', async () => {
        const f = criarFetchFalso({
          'GET /api/v1/eu/plano': () => respostaJson(200, { funcionalidades: {} }),
          'GET /api/v1/preferencias': () => respostaJson(200, PREFS),
          'GET /api/v1/tokens-api': () => respostaJson(200, { itens: [] }),
          'PUT /api/v1/preferencias': () => respostaJson(200, PREFS),
        });
        renderizarComApp(undefined, {
          rota: '/mais/configuracoes/preferencias',
          fetch: f.fetch,
          sessaoInicial: sessaoDto('USER'),
        });
        fireEvent.click(await screen.findByLabelText('Modo 50/30/20'));
        fireEvent.change(await screen.findByLabelText('Desejos (%)'), { target: { value: '45' } });
        fireEvent.click(screen.getByLabelText('Modo 50/30/20'));
        await salvar();
        expect(await screen.findByText('Preferências salvas.')).toBeTruthy();
        const put = f.chamadas.find((c) => c.method === 'PUT') as Request;
        expect(JSON.parse(await put.text())).toEqual(PREFS);
      });

      test('HU-17 #6: desligar esconde os campos e o PUT mantém os percentuais', async () => {
        const f = abrir();
        fireEvent.click(await screen.findByLabelText('Modo 50/30/20'));
        expect(screen.queryByLabelText('Desejos (%)')).toBeNull();
        expect(screen.queryByRole('link', { name: 'Classificar categorias' })).toBeNull();
        await salvar();
        expect(await screen.findByText('Preferências salvas.')).toBeTruthy();
        const put = f.chamadas.find((c) => c.method === 'PUT') as Request;
        expect(JSON.parse(await put.text())).toEqual({ ...PREFS, modoOrcamento: false });
      });
    });
  });
});
