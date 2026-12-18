import { describe, expect, test } from 'bun:test';
import type { RecorrenciaDto } from '@extrato/shared';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, corpoDe, ocioso, PREFS } from '../lancamentos/testes-lancamentos';

function fixo(extra: Partial<RecorrenciaDto> = {}): RecorrenciaDto {
  return {
    id: 5,
    descricao: 'Internet',
    estabelecimento: 'Internet',
    tipo: 'DESPESA',
    valorPadrao: 9990,
    valorVariavel: false,
    diaMes: 10,
    meioPagamento: { id: 2, nome: 'Conta própria (Pix/débito)' },
    responsavel: { id: 1, nome: 'Eu' },
    categoria: null,
    ativa: true,
    inicioCompetencia: '2026-12',
    fimCompetencia: null,
    situacao: 'ATIVA',
    ...extra,
  };
}

const lista = (itens: RecorrenciaDto[]) => () => respostaJson(200, { itens });
const posts = (f: { chamadas: Request[] }) => f.chamadas.filter((c) => c.method !== 'GET');

async function abrir(itens: RecorrenciaDto[], extra: Parameters<typeof abrirApp>[1] = {}) {
  const f = abrirApp('/mais/fixos', { 'GET /api/v1/recorrencias': lista(itens), ...extra });
  await screen.findByRole('heading', { name: 'Fixos' });
  await ocioso();
  return f;
}

const acoes = (nome: string) => screen.findByRole('button', { name: `Ações de ${nome}` });

describe('PaginaFixos', () => {
  test('HU-13 #1: cria um fixo; valor inválido liga o erro ao campo e não envia', async () => {
    const f = await abrir([fixo()], {
      'POST /api/v1/recorrencias': () => respostaJson(201, fixo({ id: 6 })),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar fixo' }));
    await ocioso();
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Internet' } });
    fireEvent.change(screen.getByLabelText('Valor'), { target: { value: 'abc' } });
    fireEvent.change(screen.getByLabelText('Dia do mês'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Começa em'), { target: { value: '2026-12' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    const erro = await screen.findByText('Informe um valor maior que zero.');
    expect(screen.getByLabelText('Valor').getAttribute('aria-describedby')).toBe(erro.id);
    expect(posts(f)).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('Valor'), { target: { value: '99,90' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    await ocioso();
    expect(await corpoDe(posts(f)[0])).toEqual({
      descricao: 'Internet',
      tipo: 'DESPESA',
      valorPadrao: 9990,
      valorVariavel: false,
      diaMes: 10,
      meioPagamentoId: 2,
      responsavelId: 1,
      categoriaId: null,
      inicioCompetencia: '2026-12',
    });
    expect(posts(f)[0]?.url).toContain('/api/v1/recorrencias');
  });

  test('HU-13 #4: valor varia envia valorVariavel e a lista mostra a etiqueta', async () => {
    const f = await abrir([fixo({ valorVariavel: true, descricao: 'Água' })], {
      'POST /api/v1/recorrencias': () => respostaJson(201, fixo({ id: 6 })),
    });
    expect(screen.getByText('Valor varia')).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar fixo' }));
    await ocioso();
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Luz' } });
    fireEvent.change(screen.getByLabelText('Valor'), { target: { value: '120' } });
    fireEvent.change(screen.getByLabelText('Dia do mês'), { target: { value: '5' } });
    fireEvent.click(screen.getByLabelText('Valor varia (marcar "a confirmar")'));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    await ocioso();
    expect((await corpoDe(posts(f)[0])).valorVariavel).toBe(true);
  });

  test('HU-13 #2: pausa e retoma', async () => {
    const f = await abrir(
      [fixo(), fixo({ id: 6, descricao: 'Aluguel', situacao: 'PAUSADA', ativa: false })],
      {
        'POST /api/v1/recorrencias/5/pausar': () => respostaJson(204),
        'POST /api/v1/recorrencias/6/retomar': () => respostaJson(204),
      },
    );
    expect(screen.getByText('Pausado')).toBeTruthy();
    fireEvent.click(await acoes('Internet'));
    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }));
    await waitFor(() =>
      expect(posts(f).map((c) => new URL(c.url).pathname)).toContain('/api/v1/recorrencias/5/pausar'),
    );
    await ocioso();
    fireEvent.click(await acoes('Aluguel'));
    fireEvent.click(screen.getByRole('button', { name: 'Retomar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(2));
    await ocioso();
    expect(new URL(posts(f)[1]?.url ?? '').pathname).toBe('/api/v1/recorrencias/6/retomar');
  });

  test('HU-13 #3: encerra no último mês e a lista mostra Encerrado em MM/AAAA', async () => {
    const f = await abrir([fixo()], {
      'POST /api/v1/recorrencias/5/encerrar': () => respostaJson(204),
    });
    fireEvent.click(await acoes('Internet'));
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar' }));
    fireEvent.change(screen.getByLabelText('Último mês'), { target: { value: '2027-01' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    await ocioso();
    expect(await corpoDe(posts(f)[0])).toEqual({ fimCompetencia: '2027-01' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ações de Internet' }));
  });

  test('item encerrado mostra Encerrado em 01/2027', async () => {
    await abrir([fixo({ situacao: 'ENCERRADA', ativa: false, fimCompetencia: '2027-01' })]);
    expect(screen.getByText('Encerrado em 01/2027')).toBeTruthy();
  });

  test('excluir fixo com lançamentos: 409 mostra o alerta e oferece Encerrar', async () => {
    await abrir([fixo()], {
      'DELETE /api/v1/recorrencias/5': () =>
        respostaProblema(
          409,
          'RECORRENCIA_COM_LANCAMENTOS',
          'Este fixo já gerou lançamentos. Encerre em vez de excluir.',
        ),
    });
    fireEvent.click(await acoes('Internet'));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain('Este fixo já gerou lançamentos. Encerre em vez de excluir.');
    await ocioso();
    fireEvent.click(screen.getByRole('button', { name: 'Encerrar' }));
    expect(screen.getByLabelText('Último mês')).toBeTruthy();
  });

  test('HU-14 #2/#3: prévia, confirmação e resultado', async () => {
    const f = await abrir([fixo()], {
      'GET /api/v1/recorrencias/geracao': () =>
        respostaJson(200, {
          competencia: '2026-12',
          itens: [
            {
              recorrenciaId: 5,
              descricao: 'Internet',
              data: '2026-12-10',
              valor: 9990,
              valorVariavel: false,
              jaGerado: false,
            },
            {
              recorrenciaId: 6,
              descricao: 'Água',
              data: '2026-12-30',
              valor: 8530,
              valorVariavel: true,
              jaGerado: false,
            },
          ],
        }),
      'POST /api/v1/recorrencias/geracao': () =>
        respostaJson(200, { competencia: '2026-12', criados: 2, jaExistentes: 0 }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Gerar fixos de 12/2026' }));
    expect(await screen.findByText('Internet · 10/12 · R$ 99,90')).toBeTruthy();
    expect(screen.getByText('Água · 30/12 · R$ 85,30 · A confirmar')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect((await screen.findByRole('status')).textContent).toContain('Fixos gerados: 2.');
    await ocioso();
    const post = posts(f).find((c) => new URL(c.url).pathname === '/api/v1/recorrencias/geracao');
    expect(await corpoDe(post)).toEqual({ competencia: '2026-12' });
  });

  test('HU-14: prévia toda já gerada não mostra valor nem Confirmar', async () => {
    await abrir([fixo()], {
      'GET /api/v1/recorrencias/geracao': () =>
        respostaJson(200, {
          competencia: '2026-12',
          itens: [
            {
              recorrenciaId: 5,
              descricao: 'Internet',
              data: '2026-12-10',
              valor: 9990,
              valorVariavel: false,
              jaGerado: true,
            },
          ],
        }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Gerar fixos de 12/2026' }));
    expect(await screen.findByText('Todos os fixos deste mês já foram gerados.')).toBeTruthy();
    expect(screen.getByText('Internet · 10/12 · Já gerado')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Confirmar' })).toBeNull();
  });

  test('HU-13: editar sem mudar nada reenvia os mesmos ids, inclusive meio e categoria inativos', async () => {
    const f = await abrir(
      [
        fixo({
          meioPagamento: { id: 9, nome: 'Cartão velho' },
          responsavel: { id: 4, nome: 'Mãe' },
          categoria: { id: 99, nome: 'Antiga', grupoOrcamento: null },
        }),
      ],
      { 'PUT /api/v1/recorrencias/5': () => respostaJson(200, fixo()) },
    );
    fireEvent.click(await acoes('Internet'));
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }));
    const meio = (await screen.findByLabelText('Meio')) as HTMLSelectElement;
    expect(meio.selectedOptions[0]?.textContent).toBe('Cartão velho (inativo)');
    expect((screen.getByLabelText('Categoria') as HTMLSelectElement).selectedOptions[0]?.textContent).toBe(
      'Antiga (inativo)',
    );
    expect((screen.getByLabelText('Quem') as HTMLSelectElement).selectedOptions[0]?.textContent).toBe('Mãe');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    await ocioso();
    const corpo = await corpoDe(posts(f)[0]);
    expect(corpo.meioPagamentoId).toBe(9);
    expect(corpo.responsavelId).toBe(4);
    expect(corpo.categoriaId).toBe(99);
  });

  test('HU-14: 422 COMPETENCIA_MUITO_FUTURA mostra o alerta e mantém a prévia', async () => {
    await abrir([fixo()], {
      'GET /api/v1/recorrencias/geracao': () =>
        respostaJson(200, {
          competencia: '2026-12',
          itens: [
            {
              recorrenciaId: 5,
              descricao: 'Internet',
              data: '2026-12-10',
              valor: 9990,
              valorVariavel: false,
              jaGerado: false,
            },
          ],
        }),
      'POST /api/v1/recorrencias/geracao': () =>
        respostaProblema(422, 'COMPETENCIA_MUITO_FUTURA', 'Só é possível gerar até o próximo mês.'),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Gerar fixos de 12/2026' }));
    await screen.findByText('Internet · 10/12 · R$ 99,90');
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Só é possível gerar até o próximo mês.',
    );
    await ocioso();
    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeTruthy();
  });

  test('excluir com sucesso foca Adicionar fixo', async () => {
    await abrir([fixo()], {
      'DELETE /api/v1/recorrencias/5': () => respostaJson(204),
    });
    fireEvent.click(await acoes('Internet'));
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await ocioso();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Adicionar fixo' })),
    );
  });

  test('vazio: mensagem e Adicionar fixo; Cancelar devolve o foco ao botão', async () => {
    await abrir([]);
    expect(await screen.findByText('Nenhum fixo ainda.')).toBeTruthy();
    const botao = screen.getByRole('button', { name: 'Adicionar fixo' });
    fireEvent.click(botao);
    await ocioso();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Adicionar fixo' })),
    );
  });

  test('erro 500: mensagem e Tentar de novo', async () => {
    abrirApp('/mais/fixos', {
      'GET /api/v1/recorrencias': () => respostaProblema(500, 'ERRO_INTERNO', 'x'),
    });
    // 5xx mostra também o código da requisição (E-03).
    expect(await screen.findByText(/Algo deu errado\. Código: req-1/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    await ocioso();
  });

  test('modo 50/30/20 desligado: nenhuma menção a grupo', async () => {
    await abrir([fixo()]);
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar fixo' }));
    await ocioso();
    expect(document.body.textContent).not.toContain('Necessidades');
  });

  test('modo 50/30/20 ligado: categoria mostra o grupo', async () => {
    await abrir([fixo()], {
      'GET /api/v1/preferencias': () => respostaJson(200, { ...PREFS, modoOrcamento: true }),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar fixo' }));
    await ocioso();
    await act(async () => {});
    expect(await screen.findByText('Mercado · Necessidades')).toBeTruthy();
  });
});
