import { describe, expect, test } from 'bun:test';
import { screen, waitFor } from '@testing-library/react';
import { criarArmazemMemoria } from '../../lib/fila-offline/armazem-memoria';
import { abrirApp, itemDeTeste, ROTAS_SEM_ENVIO } from './testes-lancamentos';

describe('FaixaPendentes (RF-LAN-13, HU-28)', () => {
  test('a faixa não aparece com a fila vazia', async () => {
    abrirApp('/mes', ROTAS_SEM_ENVIO, criarArmazemMemoria());
    await screen.findAllByRole('button', { name: 'Novo lançamento' });
    expect(screen.queryByText(/aguardando envio/)).toBeNull();
  });

  test('a faixa mostra as contagens e é anunciada por role=status', async () => {
    const armazem = criarArmazemMemoria();
    await armazem.adicionar(itemDeTeste(1));
    await armazem.adicionar(itemDeTeste(2));
    await armazem.adicionar(itemDeTeste(3, { estado: 'ATENCAO', motivo: 'Meio inativo.' }));
    abrirApp('/mes', ROTAS_SEM_ENVIO, armazem);
    const aguardando = await screen.findByText('2 lançamentos aguardando envio');
    expect(aguardando.closest('[role="status"]')).toBeTruthy();
    expect(screen.getByText('1 precisa da sua atenção')).toBeTruthy();
  });

  test('item com mais de 25 dias ganha aviso na faixa', async () => {
    const armazem = criarArmazemMemoria();
    const velho = new Date(Date.now() - 26 * 86_400_000).toISOString();
    await armazem.adicionar(itemDeTeste(1, { criadoEm: velho }));
    abrirApp('/mes', ROTAS_SEM_ENVIO, armazem);
    await waitFor(() => expect(screen.getByText(/há mais de 25 dias no aparelho/)).toBeTruthy());
  });
});
