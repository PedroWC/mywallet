import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { type RotasFalsas, respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, corpoDe, lancamento, ocioso, pagina } from './testes-lancamentos';

const BASE = {
  'GET /api/v1/lancamentos': () => respostaJson(200, pagina([lancamento()])),
  'GET /api/v1/lancamentos/7': () => respostaJson(200, lancamento()),
};
const puts = (f: { chamadas: Request[] }) => f.chamadas.filter((c) => c.method === 'PUT');

async function abrirDetalhe(rotas: RotasFalsas = {}) {
  const f = abrirApp('/lancamentos/7', { ...BASE, ...rotas });
  await waitFor(() => expect((screen.getByLabelText('Valor') as HTMLInputElement).value).toBe('R$ 45,90'));
  await waitFor(() => expect((screen.getByLabelText('Meio') as HTMLSelectElement).value).toBe('2'));
  await ocioso();
  return f;
}

function salvar() {
  fireEvent.change(screen.getByLabelText('Estabelecimento'), { target: { value: 'Comper Centro' } });
  fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
}

describe('PaginaDetalheLancamento (S-07)', () => {
  test('HU-11 #1: edita, faz PUT, invalida a lista e volta para /lancamentos', async () => {
    const f = await abrirDetalhe({ 'PUT /api/v1/lancamentos/7': () => respostaJson(200, lancamento()) });
    salvar();
    await waitFor(() => expect(puts(f)).toHaveLength(1));
    expect((await corpoDe(puts(f)[0])).estabelecimento).toBe('Comper Centro');
    expect(await screen.findByRole('heading', { name: 'Lançamentos' })).toBeTruthy();
    await ocioso();
  });

  test('HU-11 #2: 409 CONFIRMACAO_CONFERIDO_NECESSARIA → Confirmar alteração reenvia', async () => {
    let n = 0;
    const f = await abrirDetalhe({
      'PUT /api/v1/lancamentos/7': () =>
        ++n === 1
          ? respostaProblema(409, 'CONFIRMACAO_CONFERIDO_NECESSARIA', 'Este lançamento já foi conferido.')
          : respostaJson(200, lancamento()),
    });
    salvar();
    expect(await screen.findByText('Este lançamento já foi conferido.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar alteração' }));
    await waitFor(() => expect(puts(f)).toHaveLength(2));
    expect((await corpoDe(puts(f)[1])).confirmarConferido).toBe(true);
    await screen.findByRole('heading', { name: 'Lançamentos' });
    await ocioso();
  });

  test('HU-11 #3: 422 FATURA_FECHADA mostra alerta', async () => {
    await abrirDetalhe({
      'PUT /api/v1/lancamentos/7': () =>
        respostaProblema(422, 'FATURA_FECHADA', 'Fatura fechada. Reabra para editar este lançamento.'),
    });
    salvar();
    const alerta = await screen.findByRole('alert');
    expect(alerta.textContent).toContain('Fatura fechada. Reabra para editar este lançamento.');
    await ocioso();
  });

  test('excluir conferido: 409 → confirmação → DELETE ?confirmarConferido=true → lista', async () => {
    let n = 0;
    const f = await abrirDetalhe({
      'DELETE /api/v1/lancamentos/7': (req) =>
        new URL(req.url).searchParams.get('confirmarConferido') === 'true' || ++n > 1
          ? respostaJson(204)
          : respostaProblema(409, 'CONFIRMACAO_CONFERIDO_NECESSARIA', 'Este lançamento já foi conferido.'),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }));
    expect(screen.getByText('Excluir este lançamento?')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText('Este lançamento já foi conferido.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar alteração' }));
    await waitFor(() =>
      expect(
        f.chamadas.some((c) => c.method === 'DELETE' && c.url.endsWith('?confirmarConferido=true')),
      ).toBe(true),
    );
    await screen.findByRole('heading', { name: 'Lançamentos' });
    await ocioso();
  });

  test('404 → Lançamento não encontrado.', async () => {
    abrirApp('/lancamentos/7', {
      ...BASE,
      'GET /api/v1/lancamentos/7': () => respostaProblema(404, 'RECURSO_NAO_ENCONTRADO', 'não encontrado'),
    });
    expect(await screen.findByText('Lançamento não encontrado.')).toBeTruthy();
    await ocioso();
  });
  test('revisão final #16: parcela mostra o link Ver parcelamento para o parcelamento', async () => {
    const parcela = lancamento({ parcela: { parcelamentoId: 42, numero: 2, total: 10 } });
    await abrirDetalhe({ 'GET /api/v1/lancamentos/7': () => respostaJson(200, parcela) });
    const link = screen.getByRole('link', { name: 'Ver parcelamento' });
    expect(link.getAttribute('href')).toBe('/mais/parcelas?id=42');
    await ocioso();
  });

  test('revisão final #16: lançamento avulso não mostra Ver parcelamento', async () => {
    await abrirDetalhe();
    expect(screen.queryByRole('link', { name: 'Ver parcelamento' })).toBeNull();
    await ocioso();
  });

  test('RN-LAN-09: em fatura fechada, aviso literal, campos travados, sem Excluir; categoria salva', async () => {
    const f = await abrirDetalhe({
      'GET /api/v1/lancamentos/7': () => respostaJson(200, lancamento({ emFaturaFechada: true })),
      'PUT /api/v1/lancamentos/7': () => respostaJson(200, lancamento({ emFaturaFechada: true })),
    });
    expect(screen.getByRole('note').textContent).toContain(
      'Fatura fechada. Reabra para editar este lançamento.',
    );
    expect((screen.getByLabelText('Valor') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('Data') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('Meio') as HTMLSelectElement).disabled).toBe(true);
    // RN-LAN-08/09: o tipo também é travado.
    for (const r of screen.getAllByRole('radio')) expect((r as HTMLInputElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'editar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Excluir' })).toBeNull();
    expect((screen.getByLabelText('Categoria') as HTMLSelectElement).disabled).toBe(false);
    fireEvent.change(screen.getByLabelText('Categoria'), { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(puts(f)).toHaveLength(1));
    // O corpo não muda nada travado: sem competência; tipo, valor, data e meio como estavam.
    const enviado = await corpoDe(puts(f)[0]);
    expect(enviado).not.toHaveProperty('competencia');
    expect(enviado).toMatchObject({
      tipo: 'DESPESA',
      valor: 4590,
      data: '2026-12-07',
      meioPagamentoId: 2,
      categoriaId: 7,
    });
    await screen.findByRole('heading', { name: 'Lançamentos' });
    await ocioso();
  });

  test('salvar invalida também a conferência da fatura e o a receber', async () => {
    const f = await abrirDetalhe({ 'PUT /api/v1/lancamentos/7': () => respostaJson(200, lancamento()) });
    const qc = f.queryClient;
    const chaves: unknown[] = [];
    const original = qc.invalidateQueries.bind(qc);
    qc.invalidateQueries = ((filtro?: Parameters<typeof original>[0]) => {
      chaves.push(filtro?.queryKey);
      return original(filtro);
    }) as typeof qc.invalidateQueries;
    salvar();
    await screen.findByRole('heading', { name: 'Lançamentos' });
    expect(chaves).toContainEqual(['fatura']);
    expect(chaves).toContainEqual(['a-receber']);
    await ocioso();
  });

  test('RF-LAN-10: Duplicar abre a folha com valor e estabelecimento e a data de hoje; salvar faz POST', async () => {
    const f = await abrirDetalhe({
      'GET /api/v1/lancamentos/7': () =>
        respostaJson(200, lancamento({ conferido: true, data: '2026-11-03' })),
      'POST /api/v1/lancamentos': () => respostaJson(201, lancamento({ id: 99 })),
    });
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar' }));
    const folha = await screen.findByRole('dialog', { name: 'Duplicar lançamento' });
    await waitFor(() =>
      expect((within(folha).getByLabelText('Data') as HTMLInputElement).value).toBe('2026-12-07'),
    );
    expect((within(folha).getByLabelText('Valor') as HTMLInputElement).value).toBe('R$ 45,90');
    expect((within(folha).getByLabelText('Estabelecimento') as HTMLInputElement).value).toBe('Comper');
    await ocioso();
    fireEvent.click(within(folha).getByRole('button', { name: 'Salvar' }));
    await waitFor(() =>
      expect(f.chamadas.some((c) => c.method === 'POST' && c.url.endsWith('/lancamentos'))).toBe(true),
    );
    expect(puts(f)).toHaveLength(0);
    const post = f.chamadas.find((c) => c.method === 'POST' && c.url.endsWith('/lancamentos'));
    expect((await corpoDe(post)).data).toBe('2026-12-07');
    expect(post?.headers.get('Idempotency-Key')).toBeTruthy();
    await ocioso();
  });

  test('RF-LAN-10: duplicar com meio e categoria inativos não os pré-seleciona', async () => {
    abrirApp('/lancamentos/7', {
      ...BASE,
      'GET /api/v1/lancamentos/7': () =>
        respostaJson(
          200,
          lancamento({
            meioPagamento: { id: 99, nome: 'Cartão antigo' },
            categoria: { id: 98, nome: 'Antiga', grupoOrcamento: null },
          }),
        ),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Duplicar' }));
    const folha = await screen.findByRole('dialog', { name: 'Duplicar lançamento' });
    await ocioso();
    await waitFor(() =>
      expect((within(folha).getByLabelText('Meio') as HTMLSelectElement).value).not.toBe('99'),
    );
    expect(within(folha).queryByRole('option', { name: 'Cartão antigo' })).toBeNull();
    expect((within(folha).getByLabelText('Categoria') as HTMLSelectElement).value).toBe('');
    await ocioso();
  });

  test('RF-LAN-10: falha ao carregar os padrões na folha mostra erro e tentar de novo', async () => {
    await abrirDetalhe({ 'GET /api/v1/lancamentos/padroes': () => respostaJson(500, {}) });
    fireEvent.click(screen.getByRole('button', { name: 'Duplicar' }));
    const folha = await screen.findByRole('dialog', { name: 'Duplicar lançamento' });
    expect((await within(folha).findByRole('alert')).textContent).toContain('Algo deu errado');
    expect(within(folha).getByRole('button', { name: 'Tentar de novo' })).toBeTruthy();
    await ocioso();
  });
});
