import { describe, expect, test } from 'bun:test';
import type { RecorrenciaDto } from '@extrato/shared';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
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

const acoes = (nome: string) => screen.findByRole('button', { name: new RegExp(`^Ações de ${nome}`) });
const dialogo = () => screen.findByRole('dialog');
const salvar = (d: HTMLElement) => within(d).getByRole('button', { name: 'Salvar' });

describe('PaginaFixos', () => {
  test('HU-13 #1: cria um fixo; valor inválido liga o erro ao campo e não envia', async () => {
    const f = await abrir([fixo()], {
      'POST /api/v1/recorrencias': () => respostaJson(201, fixo({ id: 6 })),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar fixo' }));
    await ocioso();
    const d = await dialogo();
    fireEvent.change(within(d).getByLabelText('Descrição'), { target: { value: 'Internet' } });
    fireEvent.change(within(d).getByLabelText('Valor'), { target: { value: 'abc' } });
    fireEvent.change(within(d).getByLabelText('Dia do mês'), { target: { value: '10' } });
    fireEvent.click(salvar(d));
    const erro = await within(d).findByText('Informe um valor maior que zero.');
    expect(within(d).getByLabelText('Valor').getAttribute('aria-describedby')).toBe(erro.id);
    expect(posts(f)).toHaveLength(0);

    fireEvent.change(within(d).getByLabelText('Valor'), { target: { value: '99,90' } });
    fireEvent.click(salvar(d));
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
    expect(screen.getByRole('button', { name: /^Ações de Água/ }).textContent).toContain('Valor varia');
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar fixo' }));
    await ocioso();
    const d = await dialogo();
    fireEvent.change(within(d).getByLabelText('Descrição'), { target: { value: 'Luz' } });
    fireEvent.change(within(d).getByLabelText('Valor'), { target: { value: '120' } });
    fireEvent.change(within(d).getByLabelText('Dia do mês'), { target: { value: '5' } });
    fireEvent.click(within(d).getByLabelText('Valor varia (marcar "a confirmar")'));
    fireEvent.click(salvar(d));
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
    expect(screen.getByRole('button', { name: /^Ações de Aluguel/ }).textContent).toContain('Pausado');
    fireEvent.click(await acoes('Internet'));
    fireEvent.click(within(await dialogo()).getByRole('button', { name: 'Pausar' }));
    await waitFor(() =>
      expect(posts(f).map((c) => new URL(c.url).pathname)).toContain('/api/v1/recorrencias/5/pausar'),
    );
    await ocioso();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(await acoes('Aluguel'));
    fireEvent.click(within(await dialogo()).getByRole('button', { name: 'Retomar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(2));
    await ocioso();
    expect(new URL(posts(f)[1]?.url ?? '').pathname).toBe('/api/v1/recorrencias/6/retomar');
  });

  test('HU-13 #3: encerra no último mês e a lista mostra Encerrado em MM/AAAA', async () => {
    const f = await abrir([fixo()], {
      'POST /api/v1/recorrencias/5/encerrar': () => respostaJson(204),
    });
    const gatilho = await acoes('Internet');
    gatilho.focus(); // o clique real move o foco; fireEvent.click não
    fireEvent.click(gatilho);
    const d = await dialogo();
    fireEvent.click(within(d).getByRole('button', { name: 'Encerrar' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Próximo mês' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(posts(f)).toHaveLength(1));
    await ocioso();
    expect(await corpoDe(posts(f)[0])).toEqual({ fimCompetencia: '2027-01' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Ações de Internet/ }));
  });

  test('item encerrado mostra Encerrado em 01/2027', async () => {
    await abrir([fixo({ situacao: 'ENCERRADA', ativa: false, fimCompetencia: '2027-01' })]);
    expect(screen.getByRole('button', { name: /^Ações de Internet/ }).textContent).toContain(
      'Encerrado em 01/2027',
    );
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
    const d = await dialogo();
    fireEvent.click(within(d).getByRole('button', { name: 'Excluir' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Confirmar' }));
    expect(
      await within(d).findByText('Este fixo já gerou lançamentos. Encerre em vez de excluir.'),
    ).toBeTruthy();
    await ocioso();
    fireEvent.click(within(d).getByRole('button', { name: 'Encerrar' }));
    expect(within(d).getByRole('group', { name: 'Último mês' })).toBeTruthy();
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
    fireEvent.click(within(await dialogo()).getByRole('button', { name: 'Editar' }));
    const meio = (await screen.findByLabelText('Meio')) as HTMLSelectElement;
    expect(meio.selectedOptions[0]?.textContent).toBe('Cartão velho (inativo)');
    expect((screen.getByLabelText('Categoria') as HTMLSelectElement).selectedOptions[0]?.textContent).toBe(
      'Antiga (inativo)',
    );
    expect((screen.getByLabelText('Quem') as HTMLSelectElement).selectedOptions[0]?.textContent).toBe('Mãe');
    fireEvent.click(salvar(await dialogo()));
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

  test('excluir com sucesso fecha a folha, avisa e devolve o foco à tela', async () => {
    await abrir([fixo()], {
      'DELETE /api/v1/recorrencias/5': () => respostaJson(204),
    });
    fireEvent.click(await acoes('Internet'));
    const d = await dialogo();
    fireEvent.click(within(d).getByRole('button', { name: 'Excluir' }));
    fireEvent.click(within(d).getByRole('button', { name: 'Confirmar' }));
    await ocioso();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect((await screen.findByRole('status')).textContent).toContain('Internet excluído.');
  });

  test('vazio: mensagem e Adicionar fixo; Cancelar fecha a folha e devolve o foco ao botão', async () => {
    await abrir([]);
    expect(await screen.findByText('Nenhum fixo ainda.')).toBeTruthy();
    const botao = screen.getByRole('button', { name: 'Adicionar fixo' });
    botao.focus();
    fireEvent.click(botao);
    await ocioso();
    fireEvent.click(within(await dialogo()).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(botao));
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
    await dialogo();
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

  test('T2-O5 CA-F01: resumo mostra o que sai e o que entra, só dos fixos ativos', async () => {
    await abrir([
      fixo({ valorPadrao: 9990 }),
      fixo({ id: 6, descricao: 'Aluguel', valorPadrao: 150000 }),
      fixo({ id: 7, descricao: 'Salário', tipo: 'RECEITA', valorPadrao: 500000 }),
      fixo({ id: 8, descricao: 'Antigo', valorPadrao: 99999, situacao: 'PAUSADA', ativa: false }),
    ]);
    const resumo = screen.getByRole('region', { name: 'Resumo dos fixos' });
    expect(within(resumo).getByText('Saem por mês').nextElementSibling?.textContent).toContain('1.599,90');
    expect(within(resumo).getByText('Entram por mês').nextElementSibling?.textContent).toContain('5.000,00');
  });

  test('T2-O5 CA-F02: lista em ordem do dia, com o pausado por último', async () => {
    await abrir([
      fixo({ id: 1, descricao: 'Luz', diaMes: 20 }),
      fixo({ id: 2, descricao: 'Pausado', diaMes: 1, situacao: 'PAUSADA', ativa: false }),
      fixo({ id: 3, descricao: 'Água', diaMes: 5 }),
    ]);
    const nomes = screen
      .getAllByRole('button', { name: /^Ações de / })
      .map((b) => b.textContent?.match(/^Ações de (\p{L}+?)Dia/u)?.[1]);
    expect(nomes).toEqual(['Água', 'Luz', 'Pausado']);
  });

  test('T2-O5 CA-F03: sugestões ficam recolhidas atrás de uma linha e abrem com Criar e Dispensar', async () => {
    await abrir([fixo()], {
      'GET /api/v1/recorrencias/sugestoes': () =>
        respostaJson(200, {
          sugestoes: [
            {
              estabelecimento: 'Netflix',
              valorMediano: 4590,
              meses: [],
              categoriaId: null,
              meioPagamentoId: 2,
              responsavelId: 1,
              diaMes: 12,
            },
          ],
          aumentos: [],
        }),
    });
    const linha = await screen.findByRole('button', { name: '1 sugestão' });
    expect(linha.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(/Netflix se repete/)).toBeNull();
    fireEvent.click(linha);
    expect(await screen.findByText(/Netflix se repete/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Dispensar sugestão Netflix' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Criar fixo Netflix' }));
    const d = await dialogo();
    expect((within(d).getByLabelText('Descrição') as HTMLInputElement).value).toBe('Netflix');
  });

  test('T2-O5 CA-F06: o início usa o seletor de mês e o tipo, opções com radio', async () => {
    await abrir([fixo()]);
    fireEvent.click(await screen.findByRole('button', { name: 'Adicionar fixo' }));
    const d = await dialogo();
    expect(d.querySelector('input[type="month"]')).toBeNull();
    expect(within(d).getByRole('group', { name: 'Começa em' })).toBeTruthy();
    expect(within(d).getByRole('radio', { name: 'Despesa' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(within(d).getByRole('radio', { name: 'Reserva' }));
    expect(within(d).queryByLabelText('Meio')).toBeNull();
  });

  test('T2-O5 CA-F05: a folha do fixo ativo oferece Editar, Pausar, Encerrar e Excluir', async () => {
    await abrir([fixo()]);
    fireEvent.click(await acoes('Internet'));
    const d = await dialogo();
    for (const nome of ['Editar', 'Pausar', 'Encerrar', 'Excluir']) {
      expect(within(d).getByRole('button', { name: nome })).toBeTruthy();
    }
  });
});
