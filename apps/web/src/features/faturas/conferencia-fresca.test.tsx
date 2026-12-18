import { describe, expect, test } from 'bun:test';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react';
import { criarFetchFalso, respostaJson, sessaoDto } from '../../../test/utilitarios';
import { criarQueryClient } from '../../app/cliente-query';
import { criarClienteApi } from '../../lib/api';
import { ProvedorSessao } from '../auth/ProvedorSessao';
import { criarSessao } from '../auth/sessao';
import { useCandidatos, useConferencia } from './api';

function Sonda() {
  useConferencia(5);
  useCandidatos(5, 9, true);
  return null;
}

describe('conferência de fatura nunca usa dado em cache como fresco (M-08)', () => {
  test('CA-29: com o staleTime padrão de 30 s no cliente, a conferência e os candidatos continuam stale (0)', async () => {
    const falso = criarFetchFalso({
      'GET /api/v1/faturas/5': () => respostaJson(200, { itens: [] }),
      'GET /api/v1/faturas/5/itens/9/candidatos': () => respostaJson(200, { itens: [] }),
    });
    const queryClient = criarQueryClient();
    const sessao = criarSessao(falso.fetch);
    sessao.definir(sessaoDto('USER'));
    render(
      <QueryClientProvider client={queryClient}>
        <ProvedorSessao sessao={sessao} cliente={criarClienteApi(sessao, falso.fetch)}>
          <Sonda />
        </ProvedorSessao>
      </QueryClientProvider>,
    );
    const cache = queryClient.getQueryCache();
    await waitFor(() => {
      expect(cache.find({ queryKey: ['fatura', 5] })?.state.status).toBe('success');
      expect(cache.find({ queryKey: ['fatura', 5, 'candidatos', 9] })?.state.status).toBe('success');
    });
    expect(cache.find({ queryKey: ['fatura', 5] })?.isStale()).toBe(true);
    expect(cache.find({ queryKey: ['fatura', 5, 'candidatos', 9] })?.isStale()).toBe(true);
  });
});
