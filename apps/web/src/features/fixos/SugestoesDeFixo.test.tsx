import { beforeEach, describe, expect, test } from 'bun:test';
import type { SugestoesDeFixoDto } from '@extrato/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { respostaJson } from '../../../test/utilitarios';
import { abrirApp, corpoDe, ocioso } from '../lancamentos/testes-lancamentos';
import { chaveDoUsuario } from './dispensadas';

const CHAVE_DISPENSADAS = chaveDoUsuario('1');

const SUGESTOES: SugestoesDeFixoDto = {
  sugestoes: [
    {
      estabelecimento: 'Netflix',
      valorMediano: 4590,
      meses: ['2026-10', '2026-11', '2026-12'],
      categoriaId: null,
      meioPagamentoId: 2,
      responsavelId: 1,
      diaMes: 12,
    },
  ],
  aumentos: [
    { recorrenciaId: 5, descricao: 'Internet', valorAnterior: 10000, valorAtual: 11000, percentual: 10 },
  ],
};

async function abrir(dados: SugestoesDeFixoDto = SUGESTOES, extra: Parameters<typeof abrirApp>[1] = {}) {
  const f = abrirApp('/mais/fixos', {
    'GET /api/v1/recorrencias': () => respostaJson(200, { itens: [] }),
    'GET /api/v1/recorrencias/sugestoes': () => respostaJson(200, dados),
    ...extra,
  });
  await screen.findByRole('heading', { name: 'Fixos' });
  await ocioso();
  return f;
}

/** T2-O5 CA-F03: na tela de fixos as sugestões ficam recolhidas até tocar na linha. */
async function expandir(rotulo = '2 sugestões') {
  fireEvent.click(await screen.findByRole('button', { name: rotulo }));
}

beforeEach(() => window.localStorage.removeItem(CHAVE_DISPENSADAS));

describe('T2-O2 CA-15: sugestão de virar fixo (#5)', () => {
  test('mostra a sugestão e o aviso de aumento com texto, não só cor', async () => {
    await abrir();
    await expandir();
    expect(
      await screen.findByText('Netflix se repete todo mês, por volta de R$ 45,90, perto do dia 12.'),
    ).toBeTruthy();
    expect(screen.getByText(/Internet subiu 10%: de R\$ 100,00 para R\$ 110,00\./)).toBeTruthy();
    await ocioso();
  });

  test('"Criar fixo" abre o formulário preenchido e envia os dados da sugestão', async () => {
    const f = await abrir(SUGESTOES, {
      'POST /api/v1/recorrencias': () => respostaJson(201, { id: 9 }),
    });
    await expandir();
    fireEvent.click(await screen.findByRole('button', { name: 'Criar fixo Netflix' }));
    await ocioso();
    const d = await screen.findByRole('dialog');
    expect((within(d).getByLabelText('Descrição') as HTMLInputElement).value).toBe('Netflix');
    expect((within(d).getByLabelText('Valor') as HTMLInputElement).value).toBe('45,90');
    expect((within(d).getByLabelText('Dia do mês') as HTMLInputElement).value).toBe('12');
    fireEvent.click(within(d).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'POST')).toBe(true));
    const corpo = await corpoDe(f.chamadas.find((c) => c.method === 'POST'));
    expect(corpo).toMatchObject({ descricao: 'Netflix', valorPadrao: 4590, diaMes: 12, meioPagamentoId: 2 });
    await ocioso();
  });

  test('dispensar some e não volta ao recarregar (guardado no aparelho)', async () => {
    await abrir();
    await expandir();
    fireEvent.click(await screen.findByRole('button', { name: 'Dispensar sugestão Netflix' }));
    await waitFor(() => expect(screen.queryByText(/Netflix se repete/)).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Entendi, Internet' }));
    await waitFor(() => expect(screen.queryByText('Sugestões de fixo')).toBeNull());
    expect(JSON.parse(window.localStorage.getItem(CHAVE_DISPENSADAS) ?? '[]')).toEqual([
      'sugestao:netflix',
      'aumento:5:11000',
    ]);
    await ocioso();
  });

  test('sem novidade o bloco não aparece', async () => {
    await abrir({ sugestoes: [], aumentos: [] });
    expect(screen.queryByText('Sugestões de fixo')).toBeNull();
    await ocioso();
  });
});
