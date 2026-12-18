import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { respostaJson } from '../../../test/utilitarios';
import { criarArmazemMemoria } from '../../lib/fila-offline/armazem-memoria';
import { abrirApp, itemDeTeste, lancamento, pagina, ROTAS_SEM_ENVIO } from './testes-lancamentos';

const LISTA_VAZIA = () => respostaJson(200, pagina([]));

describe('ItemDaFila (HU-29, RF-LAN-13)', () => {
  test('item pendente aparece no topo da lista com o selo, fora do total do servidor', async () => {
    const armazem = criarArmazemMemoria();
    await armazem.adicionar(itemDeTeste(1));
    abrirApp(
      '/lancamentos',
      {
        ...ROTAS_SEM_ENVIO,
        'GET /api/v1/lancamentos': () => respostaJson(200, pagina([lancamento({ id: 9 })])),
      },
      armazem,
    );
    const secao = await screen.findByRole('list', { name: 'Aguardando envio' });
    expect(within(secao).getByText('Loja 1')).toBeTruthy();
    expect(within(secao).getByText('Aguardando envio')).toBeTruthy();
    await screen.findByText('Comper');
  });

  test('CA-07: duplicidade oferece Salvar mesmo assim e Descartar; Salvar mesmo assim reenvia com confirmarDuplicidade', async () => {
    const armazem = criarArmazemMemoria();
    await armazem.adicionar(
      itemDeTeste(1, { estado: 'ATENCAO', motivo: 'Já existe um lançamento igual.', duplicidade: true }),
    );
    const f = abrirApp(
      '/lancamentos',
      {
        'GET /api/v1/lancamentos': LISTA_VAZIA,
        'POST /api/v1/lancamentos': () => respostaJson(201, lancamento({ id: 30 })),
      },
      armazem,
    );
    expect(await screen.findByText('Precisa de atenção')).toBeTruthy();
    expect(screen.getByText('Já existe um lançamento igual.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Descartar' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Salvar mesmo assim' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'POST')).toBe(true));
    const post = f.chamadas.find((c) => c.method === 'POST');
    expect(JSON.parse(await (post as Request).clone().text()).confirmarDuplicidade).toBe(true);
    expect(post?.headers.get('Idempotency-Key')).toBe('c1');
    await waitFor(async () => expect(await armazem.listar('1')).toEqual([]));
  });

  test('CA-08: erro de cadastro oferece Editar e Descartar e mostra a mensagem do servidor', async () => {
    const armazem = criarArmazemMemoria();
    await armazem.adicionar(itemDeTeste(1, { estado: 'ATENCAO', motivo: 'Meio de pagamento inativo.' }));
    abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': LISTA_VAZIA }, armazem);
    expect(await screen.findByText('Meio de pagamento inativo.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Editar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Descartar' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Salvar mesmo assim' })).toBeNull();
  });

  test('Editar reabre a folha com os dados do item; salvar mantém a chave e reenvia', async () => {
    const armazem = criarArmazemMemoria();
    await armazem.adicionar(itemDeTeste(1, { estado: 'ATENCAO', motivo: 'Meio de pagamento inativo.' }));
    const f = abrirApp(
      '/lancamentos',
      {
        'GET /api/v1/lancamentos': LISTA_VAZIA,
        'POST /api/v1/lancamentos': () => respostaJson(201, lancamento({ id: 31 })),
      },
      armazem,
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Editar lançamento pendente' });
    expect((within(dialogo).getByLabelText('Estabelecimento') as HTMLInputElement).value).toBe('Loja 1');
    fireEvent.change(within(dialogo).getByLabelText('Estabelecimento'), {
      target: { value: 'Loja corrigida' },
    });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(f.chamadas.some((c) => c.method === 'POST')).toBe(true));
    const post = f.chamadas.find((c) => c.method === 'POST');
    expect(post?.headers.get('Idempotency-Key')).toBe('c1');
    expect(JSON.parse(await (post as Request).clone().text()).estabelecimento).toBe('Loja corrigida');
  });

  test('Descartar pede confirmação com o botão de perigo e só então remove', async () => {
    const armazem = criarArmazemMemoria();
    await armazem.adicionar(itemDeTeste(1, { estado: 'ATENCAO', motivo: 'x' }));
    abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': LISTA_VAZIA }, armazem);
    fireEvent.click(await screen.findByRole('button', { name: 'Descartar' }));
    const confirmar = screen.getByRole('button', { name: 'Sim, descartar' });
    expect(confirmar.className).toContain('bg-perigo');
    expect((await armazem.listar('1')).length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect((await armazem.listar('1')).length).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sim, descartar' }));
    await waitFor(async () => expect(await armazem.listar('1')).toEqual([]));
  });

  test('as ações têm alvo de toque de pelo menos 44 px (min-h-11)', async () => {
    const armazem = criarArmazemMemoria();
    await armazem.adicionar(itemDeTeste(1, { estado: 'ATENCAO', motivo: 'x' }));
    abrirApp('/lancamentos', { 'GET /api/v1/lancamentos': LISTA_VAZIA }, armazem);
    for (const nome of ['Editar', 'Descartar']) {
      expect((await screen.findByRole('button', { name: nome })).className).toContain('min-h-11');
    }
  });
});
