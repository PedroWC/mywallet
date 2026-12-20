import { describe, expect, test } from 'bun:test';
import type { PainelAdminDto } from '@extrato/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { criarFetchFalso, renderizarComApp, respostaJson, sessaoDto } from '../../../test/utilitarios';

const dias = (valores: Record<string, number> = {}) =>
  Array.from({ length: 30 }, (_, i) => {
    const dia = `2026-11-${String(8 + i).padStart(2, '0')}`.replace(
      /^2026-11-(3[1-9]|[4-9]\d)$/,
      (_, d) => `2026-12-${String(Number(d) - 30).padStart(2, '0')}`,
    );
    return { dia, total: valores[dia] ?? 0, concluidas: 0, falhas: 0 };
  });

const painel = (extra: Partial<PainelAdminDto> = {}): PainelAdminDto => ({
  geradoEm: '2026-12-07T12:00:00Z',
  email: { configurado: true, falhas24h: 0 },
  usuarios: { ativos: 5, bloqueados: 1, administradores: 2 },
  convites: { pendentes: 3, expirados: 0 },
  importacoes: dias().map(({ dia, concluidas, falhas }) => ({ dia, concluidas, falhas })),
  erros: dias({ '2026-12-03': 2 }).map(({ dia, total }) => ({ dia, total })),
  grupos: [
    {
      mensagem: 'Falha ao salvar',
      origem: 'excecao',
      rota: '/lancamentos',
      total: 3,
      ultimoEm: '2026-12-07T10:00:00Z',
    },
  ],
  atencao: [
    { codigo: 'ERROS_24H', quantidade: 2 },
    { codigo: 'USUARIOS_BLOQUEADOS', quantidade: 1 },
  ],
  ...extra,
});

function abrir(rotas: Parameters<typeof criarFetchFalso>[0]) {
  const f = criarFetchFalso(rotas);
  renderizarComApp(undefined, { rota: '/mais/admin', fetch: f.fetch, sessaoInicial: sessaoDto('ADMIN') });
  return f;
}

describe('PainelOperacional (9c)', () => {
  test('mostra pontos de atenção, indicadores e erros agrupados, sem dado financeiro', async () => {
    abrir({ 'GET /api/v1/admin/painel': () => respostaJson(200, painel()) });
    expect(await screen.findByText('2 pontos pedem atenção')).toBeTruthy();
    expect(screen.getByText('2 erros do navegador nas últimas 24 horas')).toBeTruthy();
    expect(screen.getByText('1 usuário bloqueado')).toBeTruthy();
    expect(screen.getByText('Usuários ativos').nextElementSibling?.textContent).toBe('5');
    expect(screen.getByText('Falha ao salvar')).toBeTruthy();
  });

  test('sem pontos de atenção diz que está tudo certo', async () => {
    abrir({ 'GET /api/v1/admin/painel': () => respostaJson(200, painel({ atencao: [], grupos: [] })) });
    expect(await screen.findByText('Tudo certo: nada pede atenção agora.')).toBeTruthy();
    expect(screen.getByText('Nenhum erro do navegador neste período.')).toBeTruthy();
  });

  test('escolher um dia da linha do tempo pede só aquele dia e permite voltar', async () => {
    const f = abrir({
      'GET /api/v1/admin/painel': (req) =>
        respostaJson(200, new URL(req.url).searchParams.get('dia') ? painel({ grupos: [] }) : painel()),
    });
    await screen.findByText('Falha ao salvar');
    fireEvent.click(screen.getByRole('button', { name: '03/12/2026: 2 erros' }));
    expect(await screen.findByText('Mostrando só 03/12/2026.')).toBeTruthy();
    await waitFor(() => expect(f.chamadas.some((c) => c.url.includes('dia=2026-12-03'))).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Ver os 30 dias' }));
    expect(await screen.findByText('Falha ao salvar')).toBeTruthy();
  });
});
