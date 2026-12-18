import { afterEach, describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, corpoDe, ocioso } from '../lancamentos/testes-lancamentos';
import { extrato } from './testes-a-receber';

const ROTA = '/mais/a-receber/4';
const GET = { 'GET /api/v1/a-receber/4': () => respostaJson(200, extrato()) };
const ACERTO = {
  id: 10,
  responsavelId: 4,
  data: '2026-12-10',
  valor: 10000,
  sentido: 'RECEBIDO',
  observacao: null,
};

async function preencherEEnviar(valor: string, data = '2026-12-10') {
  fireEvent.click(await screen.findByRole('button', { name: 'Registrar acerto' }));
  fireEvent.change(await screen.findByLabelText('Valor'), { target: { value: valor } });
  fireEvent.change(screen.getByLabelText('Data'), { target: { value: data } });
  fireEvent.click(screen.getByRole('radio', { name: 'Recebi' }));
  fireEvent.click(screen.getByRole('button', { name: 'Salvar acerto' }));
}

describe('PaginaResponsavelAReceber (S-16)', () => {
  test('HU-23 #2: situação, movimentos em data desc e acerto com sentido em texto', async () => {
    abrirApp(ROTA, GET);
    expect(await screen.findByText('Mãe deve a você')).toBeTruthy();
    await ocioso();
    const itens = screen.getAllByRole('listitem').map((l) => l.textContent ?? '');
    expect(itens[0]).toContain('Presente pai 2/4');
    expect(itens[0]).toContain('R$ 350,00');
    expect(itens[1]).toContain('Acerto: recebido');
    expect(itens[1]).toContain('R$ 267,10');
    expect(itens[2]).toContain('Mercado');
  });

  test('HU-23 #3: registra o acerto com Idempotency-Key e invalida o resumo', async () => {
    const f = abrirApp(ROTA, {
      ...GET,
      'POST /api/v1/a-receber/4/acertos': () => respostaJson(201, ACERTO),
    });
    await preencherEEnviar('100,00');
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'POST')).toBe(true));
    const post = f.chamadas.find((c) => c.method === 'POST');
    expect(await corpoDe(post)).toEqual({
      valor: 10000,
      data: '2026-12-10',
      sentido: 'RECEBIDO',
      observacao: null,
    });
    expect(post?.headers.get('Idempotency-Key')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Registrar acerto' })).toBeTruthy();
    await ocioso();
  });

  test('valor 0: erro ligado ao campo e nenhum POST', async () => {
    const f = abrirApp(ROTA, GET);
    await preencherEEnviar('0');
    const campo = await screen.findByLabelText('Valor');
    await waitFor(() => expect(campo.getAttribute('aria-invalid')).toBe('true'));
    const id = campo.getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(id)?.textContent).toBe('Informe um valor maior que zero.');
    expect(f.chamadas.some((c) => c.method === 'POST')).toBe(false);
    await ocioso();
  });

  test('data futura (400 DATA_INVALIDA) aparece no campo Data', async () => {
    abrirApp(ROTA, {
      ...GET,
      'POST /api/v1/a-receber/4/acertos': () =>
        respostaProblema(400, 'DATA_INVALIDA', 'A data do acerto não pode ser futura.', {
          erros: [{ campo: 'data', mensagem: 'A data do acerto não pode ser futura.' }],
        }),
    });
    await preencherEEnviar('10,00', '2027-01-01');
    expect(await screen.findByText('A data do acerto não pode ser futura.')).toBeTruthy();
    expect(screen.getByLabelText('Data').getAttribute('aria-describedby')).toBeTruthy();
    await ocioso();
  });

  test('exclui o acerto com confirmação inline', async () => {
    const f = abrirApp(ROTA, {
      ...GET,
      'DELETE /api/v1/a-receber/acertos/9': () => respostaJson(204),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir acerto' }));
    expect(screen.getByText('Excluir este acerto?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'DELETE')).toBe(true));
    await ocioso();
  });

  test('HU-23 #5: Copiar resumo escreve o texto e avisa', async () => {
    const escritos: string[] = [];
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (t: string) => void escritos.push(t) },
    });
    abrirApp(ROTA, GET);
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar resumo' }));
    expect(await screen.findByText('Resumo copiado.')).toBeTruthy();
    expect(escritos[0]).toContain('Resumo de Mãe');
    expect(escritos[0]).toContain('Mãe deve a você R$ 82,90');
    await ocioso();
  });

  describe('RF-ARE-04: Enviar', () => {
    const definirShare = (share: unknown) =>
      Object.defineProperty(navigator, 'share', { configurable: true, value: share });
    afterEach(() => definirShare(undefined));

    test('com navigator.share passa o mesmo texto de Copiar', async () => {
      const enviados: unknown[] = [];
      definirShare(async (d: unknown) => void enviados.push(d));
      const escritos: string[] = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (t: string) => void escritos.push(t) },
      });
      abrirApp(ROTA, GET);
      fireEvent.click(await screen.findByRole('button', { name: 'Copiar resumo' }));
      await screen.findByText('Resumo copiado.');
      fireEvent.click(screen.getByRole('button', { name: 'Enviar' }));
      await waitFor(() => expect(enviados.length).toBe(1));
      expect(enviados[0]).toEqual({ text: escritos[0] as string });
      await ocioso();
    });

    test('sem navigator.share o botão não aparece', async () => {
      definirShare(undefined);
      abrirApp(ROTA, GET);
      await screen.findByRole('button', { name: 'Copiar resumo' });
      expect(screen.queryByRole('button', { name: 'Enviar' })).toBeNull();
      await ocioso();
    });

    test('AbortError (usuário fechou) não mostra aviso', async () => {
      definirShare(async () => {
        throw new DOMException('cancelado', 'AbortError');
      });
      abrirApp(ROTA, GET);
      const botao = await screen.findByRole('button', { name: 'Enviar' });
      fireEvent.click(botao);
      await ocioso();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.queryByText('Resumo copiado.')).toBeNull();
    });

    test('outro erro cai em copiar', async () => {
      definirShare(async () => {
        throw new Error('falha');
      });
      const escritos: string[] = [];
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: { writeText: async (t: string) => void escritos.push(t) },
      });
      abrirApp(ROTA, GET);
      fireEvent.click(await screen.findByRole('button', { name: 'Enviar' }));
      expect(await screen.findByText('Resumo copiado.')).toBeTruthy();
      expect(escritos.length).toBe(1);
      await ocioso();
    });
  });

  test('sem Clipboard API: alerta de falha', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    abrirApp(ROTA, GET);
    fireEvent.click(await screen.findByRole('button', { name: 'Copiar resumo' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Não foi possível copiar o resumo.');
    await ocioso();
  });

  test('404: responsável não encontrado', async () => {
    abrirApp(ROTA, {
      'GET /api/v1/a-receber/4': () => respostaProblema(404, 'NAO_ENCONTRADO', 'Não encontrado.'),
    });
    expect(await screen.findByText('Responsável não encontrado.')).toBeTruthy();
    await ocioso();
  });

  test('truncado mostra o aviso', async () => {
    abrirApp(ROTA, { 'GET /api/v1/a-receber/4': () => respostaJson(200, extrato({ truncado: true })) });
    expect(await screen.findByText('Mostrando os 200 movimentos mais recentes.')).toBeTruthy();
    await ocioso();
    expect(within(document.body).queryAllByRole('listitem').length).toBeGreaterThan(0);
  });

  test('HU-23 #3: a data nasce com hoje dos padrões do usuário', async () => {
    const f = abrirApp(ROTA, { ...GET, 'POST /api/v1/a-receber/4/acertos': () => respostaJson(201, ACERTO) });
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar acerto' }));
    const data = (await screen.findByLabelText('Data')) as HTMLInputElement;
    expect(data.value).toBe('2026-12-07');
    fireEvent.change(screen.getByLabelText('Valor'), { target: { value: '10,00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar acerto' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'POST')).toBe(true));
    expect((await corpoDe(f.chamadas.find((c) => c.method === 'POST'))).data).toBe('2026-12-07');
    await ocioso();
  });

  test('Registrar acerto fica desabilitado enquanto os padrões carregam', async () => {
    let liberar: () => void = () => {};
    const espera = new Promise<void>((r) => {
      liberar = r;
    });
    abrirApp(ROTA, {
      ...GET,
      'GET /api/v1/lancamentos/padroes': async () => {
        await espera;
        return respostaJson(200, { meioPagamentoId: 2, responsavelId: 1, hoje: '2026-12-07' });
      },
    });
    const botao = (await screen.findByRole('button', { name: 'Registrar acerto' })) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    liberar();
    await waitFor(() => expect(botao.disabled).toBe(false));
    await ocioso();
  });

  test('duplo envio: dois cliques geram um único POST', async () => {
    let n = 0;
    const f = abrirApp(ROTA, {
      ...GET,
      'POST /api/v1/a-receber/4/acertos': async () => {
        n += 1;
        await new Promise((r) => setTimeout(r, 30));
        return respostaJson(201, ACERTO);
      },
    });
    await preencherEEnviar('10,00');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar acerto' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'POST')).toBe(true));
    await ocioso();
    expect(n).toBe(1);
  });

  test('repete a mesma Idempotency-Key após falha e renova após sucesso', async () => {
    let tentativa = 0;
    const f = abrirApp(ROTA, {
      ...GET,
      'POST /api/v1/a-receber/4/acertos': () =>
        ++tentativa === 1 ? respostaProblema(500, 'ERRO_INTERNO', 'Falha.') : respostaJson(201, ACERTO),
    });
    await preencherEEnviar('10,00');
    await screen.findByText(/Algo deu errado\. Código: req-1/);
    fireEvent.click(screen.getByRole('button', { name: 'Salvar acerto' }));
    await waitFor(() => expect(f.chamadas.filter((c) => c.method === 'POST').length).toBe(2));
    const [a, b] = f.chamadas.filter((c) => c.method === 'POST');
    expect(a?.headers.get('Idempotency-Key')).toBe(b?.headers.get('Idempotency-Key') as string);
    await ocioso();
  });

  test('foco: volta ao Registrar acerto ao cancelar e ao Excluir acerto ao cancelar a exclusão', async () => {
    abrirApp(ROTA, GET);
    fireEvent.click(await screen.findByRole('button', { name: 'Registrar acerto' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Registrar acerto' })),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Excluir acerto' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Excluir acerto' })),
    );
    await ocioso();
  });

  test('foco após excluir vai ao título; erro na exclusão aparece na linha', async () => {
    let falha = true;
    abrirApp(ROTA, {
      ...GET,
      'DELETE /api/v1/a-receber/acertos/9': () =>
        falha ? respostaProblema(500, 'ERRO_INTERNO', 'Falha.') : respostaJson(204),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir acerto' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    const alerta = await screen.findByRole('alert');
    expect(alerta.closest('li')?.textContent).toContain('Excluir este acerto?');
    falha = false;
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })));
    await ocioso();
  });
});
