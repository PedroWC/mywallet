import { describe, expect, test } from 'bun:test';
import type { ParcelamentoDetalheDto, ParcelamentoDto } from '@extrato/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, corpoDe, lancamento, ocioso } from '../lancamentos/testes-lancamentos';

function parcelamento(extra: Partial<ParcelamentoDto> = {}): ParcelamentoDto {
  return {
    id: 9,
    estabelecimento: 'gta6',
    valorParcela: 11247,
    totalParcelas: 4,
    valorTotal: 44988,
    dataCompra: '2026-12-07',
    primeiraCompetencia: '2026-12',
    meioPagamento: { id: 2, nome: 'Conta própria (Pix/débito)' },
    responsavel: { id: 1, nome: 'Eu' },
    categoria: null,
    cancelado: false,
    parcelasRestantes: 3,
    valorRestante: 33741,
    ...extra,
  };
}

function detalhe(extra: Partial<ParcelamentoDto> = {}): ParcelamentoDetalheDto {
  const comp = ['2026-12', '2027-01', '2027-02', '2027-03'];
  return {
    ...parcelamento(extra),
    parcelas: comp.map((c, i) =>
      lancamento({
        id: 100 + i,
        competencia: c,
        valor: 11247,
        conferido: i === 0,
        parcela: { parcelamentoId: 9, numero: i + 1, total: 4 },
      }),
    ),
  };
}

const mesProj = (competencia: string, o: Record<string, number>) => ({
  competencia,
  parcelas: 0,
  fixosDespesa: 0,
  fixosReceita: 0,
  comprometido: 0,
  sobra: 0,
  ...o,
});
const PROJECAO = {
  estimativa: true,
  meses: [
    mesProj('2026-12', {
      parcelas: 11247,
      fixosDespesa: 100000,
      fixosReceita: 500000,
      comprometido: 111247,
      sobra: 388753,
    }),
    mesProj('2027-01', { parcelas: 11247, fixosDespesa: 600000, comprometido: 611247, sobra: -611247 }),
  ],
};

const AVENCER = { itens: [{ competencia: '2027-01', quantidade: 2, total: 22494 }] };

async function abrir(
  rota = '/mais/parcelas',
  itens: ParcelamentoDto[] = [parcelamento()],
  extra: Parameters<typeof abrirApp>[1] = {},
) {
  const f = abrirApp(rota, {
    'GET /api/v1/parcelamentos': () => respostaJson(200, { itens }),
    'GET /api/v1/parcelamentos/a-vencer': () => respostaJson(200, AVENCER),
    'GET /api/v1/projecao': () => respostaJson(200, PROJECAO),
    'GET /api/v1/parcelamentos/9': () => respostaJson(200, detalhe()),
    ...extra,
  });
  await screen.findByRole('heading', { name: 'Parcelas' });
  await ocioso();
  return f;
}

const escritas = (f: { chamadas: Request[] }) => f.chamadas.filter((c) => c.method !== 'GET');

describe('T2-O2 CA-12: projeção na tela Parcelas (S-09)', () => {
  test('mostra a estimativa com Sobra e Falta com texto, não só cor', async () => {
    await abrir();
    const t = await screen.findByRole('table', { name: 'Quanto já está comprometido' });
    expect(screen.getByText(/Estimativa:/)).toBeTruthy();
    expect(t.textContent).toContain('Sobra R$ 3.887,53');
    expect(t.textContent).toContain('Falta R$ 6.112,47');
    await ocioso();
  });

  test('vazio: sem nada comprometido mostra a mensagem', async () => {
    await abrir('/mais/parcelas', [parcelamento()], {
      'GET /api/v1/projecao': () => respostaJson(200, { estimativa: true, meses: [mesProj('2026-12', {})] }),
    });
    expect(await screen.findByText('Nada comprometido nos próximos meses.')).toBeTruthy();
    await ocioso();
  });

  test('erro: mostra "Tentar de novo" só na projeção', async () => {
    await abrir('/mais/parcelas', [parcelamento()], {
      'GET /api/v1/projecao': () => respostaProblema(500, 'ERRO_INTERNO', 'falhou'),
    });
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    await ocioso();
  });
});

describe('PaginaParcelas (S-09)', () => {
  test('RF-PAR: a vencer por mês e lista com restantes', async () => {
    await abrir();
    expect(await screen.findByText('A vencer por mês')).toBeTruthy();
    expect(screen.getByText('01/2027 · 2 parcelas · R$ 224,94')).toBeTruthy();
    expect(screen.getByText('gta6')).toBeTruthy();
    expect(screen.getByText('R$ 112,47 × 4')).toBeTruthy();
    expect(screen.getByText('Restam 3 · R$ 337,41')).toBeTruthy();
    await ocioso();
  });

  test('item expande o detalhe com as parcelas e Conferido', async () => {
    await abrir();
    fireEvent.click(await screen.findByRole('button', { name: /gta6/ }));
    expect(await screen.findByText('1/4 · 12/2026 · R$ 112,47 · Conferido')).toBeTruthy();
    expect(screen.getByText('4/4 · 03/2027 · R$ 112,47')).toBeTruthy();
    await ocioso();
  });

  test('?id= abre o item expandido', async () => {
    await abrir('/mais/parcelas?id=9');
    expect(await screen.findByText('2/4 · 01/2027 · R$ 112,47')).toBeTruthy();
    await ocioso();
  });

  test('cancelar pede confirmação, envia POST e marca Cancelado', async () => {
    let cancelado = false;
    const f = await abrir('/mais/parcelas?id=9', [parcelamento()], {
      'GET /api/v1/parcelamentos': () =>
        respostaJson(200, {
          itens: [parcelamento(cancelado ? { cancelado: true, parcelasRestantes: 0, valorRestante: 0 } : {})],
        }),
      'POST /api/v1/parcelamentos/9/cancelar': () => {
        cancelado = true;
        return respostaJson(200, detalhe({ cancelado: true, parcelasRestantes: 0, valorRestante: 0 }));
      },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar parcelamento' }));
    expect(
      screen.getByText('Cancelar parcelamento? As parcelas futuras não conferidas serão removidas.'),
    ).toBeTruthy();
    expect(escritas(f)).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(escritas(f)).toHaveLength(1));
    expect(new URL(escritas(f)[0]?.url ?? '').pathname).toBe('/api/v1/parcelamentos/9/cancelar');
    expect(await screen.findByText('Cancelado')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancelar parcelamento' })).toBeNull();
    await ocioso();
  });

  test('editar valor, quem e categoria envia PUT', async () => {
    const f = await abrir('/mais/parcelas?id=9', [parcelamento()], {
      'PUT /api/v1/parcelamentos/9': () => respostaJson(200, detalhe({ valorParcela: 12000 })),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    expect(await screen.findByText('Só as parcelas futuras não conferidas são alteradas.')).toBeTruthy();
    await waitFor(() =>
      expect((screen.getByLabelText('Valor da parcela') as HTMLInputElement).value).toBe('112,47'),
    );
    fireEvent.change(screen.getByLabelText('Valor da parcela'), { target: { value: '120,00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(escritas(f)).toHaveLength(1));
    expect(escritas(f)[0]?.method).toBe('PUT');
    expect(await corpoDe(escritas(f)[0])).toEqual({
      valorParcela: 12000,
      responsavelId: 1,
      categoriaId: null,
    });
    await ocioso();
  });

  test('editar mantém responsável inativo como "(inativo)"', async () => {
    await abrir('/mais/parcelas?id=9', [parcelamento({ responsavel: { id: 77, nome: 'Tio' } })], {
      'GET /api/v1/parcelamentos/9': () =>
        respostaJson(200, detalhe({ responsavel: { id: 77, nome: 'Tio' } })),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    await screen.findByLabelText('Valor da parcela');
    const sel = screen.getByLabelText('Quem') as HTMLSelectElement;
    expect(sel.value).toBe('77');
    expect(sel.textContent).toContain('Tio (inativo)');
    await ocioso();
  });

  test('vazio e erro com os textos padrão', async () => {
    await abrir('/mais/parcelas', [], {
      'GET /api/v1/parcelamentos/a-vencer': () => respostaJson(200, { itens: [] }),
    });
    expect(await screen.findByText('Nenhuma compra parcelada.')).toBeTruthy();
    await ocioso();
  });

  test('erro na lista mostra Tentar de novo', async () => {
    abrirApp('/mais/parcelas', {
      'GET /api/v1/parcelamentos': () => respostaProblema(500, 'ERRO_INTERNO', 'falhou'),
      'GET /api/v1/parcelamentos/a-vencer': () => respostaJson(200, AVENCER),
      'GET /api/v1/projecao': () => respostaJson(200, PROJECAO),
    });
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    await ocioso();
  });

  test('A vencer: erro com Tentar de novo e vazio próprio', async () => {
    abrirApp('/mais/parcelas', {
      'GET /api/v1/parcelamentos': () => respostaJson(200, { itens: [parcelamento()] }),
      'GET /api/v1/parcelamentos/a-vencer': () => respostaProblema(500, 'ERRO_INTERNO', 'falhou'),
      'GET /api/v1/projecao': () => respostaJson(200, PROJECAO),
    });
    expect(await screen.findByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    await ocioso();
  });

  test('A vencer vazio mostra mensagem própria', async () => {
    await abrir('/mais/parcelas', [parcelamento()], {
      'GET /api/v1/parcelamentos/a-vencer': () => respostaJson(200, { itens: [] }),
    });
    expect(await screen.findByText('Nenhuma parcela a vencer.')).toBeTruthy();
    await ocioso();
  });

  test('detalhe sem parcelas mostra "Nenhuma parcela."', async () => {
    await abrir('/mais/parcelas?id=9', [parcelamento()], {
      'GET /api/v1/parcelamentos/9': () => respostaJson(200, { ...detalhe(), parcelas: [] }),
    });
    expect(await screen.findByText('Nenhuma parcela.')).toBeTruthy();
    await ocioso();
  });

  test('painel sempre existe (aria-controls válido) e fica hidden quando fechado', async () => {
    await abrir();
    const botao = await screen.findByRole('button', { name: /gta6/ });
    const painel = document.getElementById(botao.getAttribute('aria-controls') ?? '');
    expect(painel?.hasAttribute('hidden')).toBe(true);
    fireEvent.click(botao);
    expect(painel?.hasAttribute('hidden')).toBe(false);
    await ocioso();
  });

  test('depois de editar, o foco volta ao botão do item', async () => {
    await abrir('/mais/parcelas?id=9', [parcelamento()], {
      'PUT /api/v1/parcelamentos/9': () => respostaJson(200, detalhe()),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    await screen.findByLabelText('Valor da parcela');
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(document.activeElement?.id).toBe('parcelamento-9-botao'));
    await ocioso();
  });

  test('T2-O5 CA-A05: cada compra mostra o progresso n/N das parcelas pagas', async () => {
    await abrir();
    const botao = await screen.findByRole('button', { name: /gta6/ });
    expect(botao.textContent).toContain('1/4 pagas');
    await ocioso();
  });

  test('T2-O5 CA-A05: o comprometido por mês soma parcelas e fixos em centavos exatos e a tabela fica atrás de "Ver em tabela"', async () => {
    await abrir();
    const barras = await screen.findAllByText(/Parcelas R\$ .* · Fixos R\$ /);
    expect(barras).toHaveLength(2);
    const dezembro = barras[0]?.closest('li') as HTMLElement;
    expect(barras[0]?.textContent).toBe('Parcelas R$ 112,47 · Fixos R$ 1.000,00');
    expect(within(dezembro).getByText('R$ 1.112,47')).toBeTruthy(); // 11247 + 100000, sem arredondar
    const botao = screen.getByRole('button', { name: 'Ver em tabela' });
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(botao);
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    await ocioso();
  });
});
