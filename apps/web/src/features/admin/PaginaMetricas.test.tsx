import { describe, expect, test } from 'bun:test';
import type { MetricasDto } from '@extrato/shared';
import { fireEvent, screen, within } from '@testing-library/react';
import {
  criarFetchFalso,
  type RotasFalsas,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

type Mes = MetricasDto['meses'][number];
const mes = (m: string, extra: Partial<Mes> = {}): Mes => ({
  mes: m,
  parcial: false,
  cadastros: 0,
  ativacao: { total: 0, de: 0, emObservacao: 0 },
  conversaoDoTeste: { total: 0, de: 0, emObservacao: 0 },
  cancelamentos: 0,
  recebidoCentavos: 0,
  ...extra,
});
const VAZIAS: MetricasDto = {
  geradoEm: '2026-12-24T12:00:00Z',
  pagantesHoje: 0,
  receitaRecorrenteCentavos: 0,
  meses: [mes('2026-11'), mes('2026-12', { parcial: true })],
};
const CHEIAS: MetricasDto = {
  ...VAZIAS,
  pagantesHoje: 21,
  receitaRecorrenteCentavos: 39800,
  meses: [
    mes('2026-11', {
      cadastros: 12,
      ativacao: { total: 3, de: 8, emObservacao: 0 },
      conversaoDoTeste: { total: 0, de: 0, emObservacao: 2 },
      recebidoCentavos: 35820,
    }),
    mes('2026-12', {
      parcial: true,
      cadastros: 7,
      ativacao: { total: 3, de: 4, emObservacao: 3 },
      conversaoDoTeste: { total: 1, de: 2, emObservacao: 1 },
      cancelamentos: 1,
      recebidoCentavos: 33830,
    }),
  ],
};

function abrir(rotas: RotasFalsas) {
  const f = criarFetchFalso(rotas);
  renderizarComApp(undefined, {
    rota: '/mais/admin/metricas',
    fetch: f.fetch,
    sessaoInicial: sessaoDto('FINANCEIRO'),
  });
  return f;
}
const com = (dto: MetricasDto) => ({ 'GET /api/v1/admin/metricas': () => respostaJson(200, dto) });
const linhas = (tabela: string) =>
  within(screen.getByRole('table', { name: tabela }))
    .getAllByRole('row')
    .slice(1)
    .map((l) => [
      within(l).getByRole('rowheader').querySelector('.sr-only')?.textContent,
      within(l).getByRole('cell').textContent,
    ]);

describe('PaginaMetricas (T2-O8, D3)', () => {
  test('T2-O8 CA-M08: cada métrica é uma tabela, do mês atual ao mais antigo, com o atual parcial', async () => {
    abrir(com(CHEIAS));
    expect(await screen.findByRole('heading', { level: 1, name: 'Métricas' })).toBeTruthy();
    expect(screen.getAllByRole('table')).toHaveLength(5);
    expect(linhas('Cadastros')).toEqual([
      ['dezembro de 2026, parcial', '7'],
      ['novembro de 2026', '12'],
    ]);
    expect(linhas('Recebido').map((l) => l[1]?.replace(/\s/g, ' '))).toEqual(['R$ 338,30', 'R$ 358,20']);
    expect(screen.getByText('21')).toBeTruthy();
    expect(document.body.textContent?.replace(/\s/g, ' ')).toContain('R$ 398,00');
  });

  test('T2-O8 CA-M08: a proporção traz numerador, denominador e percentual', async () => {
    abrir(com(CHEIAS));
    await screen.findByRole('table', { name: 'Ativação' });
    const lido = (tabela: string) =>
      within(screen.getByRole('table', { name: tabela }))
        .getAllByRole('cell')
        .map((c) => c.querySelector('.sr-only')?.textContent);
    expect(lido('Ativação')).toEqual(['3 de 4 (75%)', '3 de 8 (38%)']);
    expect(lido('Conversão do teste')).toEqual(['1 de 2 (50%)', 'sem base para calcular']);
  });

  test('T2-O8 CA-M03: quem ainda está em observação aparece à parte, por mês', async () => {
    abrir(com(CHEIAS));
    expect(await screen.findByText(/Em observação: 3 em dezembro\./)).toBeTruthy();
    expect(screen.getByText(/Em observação: 1 em dezembro, 2 em novembro\./)).toBeTruthy();
  });

  test('T2-O8 CA-M02: sem nenhum dado, avisa, mostra "—" e nunca 0%', async () => {
    abrir(com(VAZIAS));
    expect(await screen.findByText(/Nenhum cadastro, teste ou pagamento/)).toBeTruthy();
    expect(screen.getAllByText('—').length).toBe(4);
    expect(document.body.textContent).not.toContain('0%');
  });

  test('T2-O8 RN-MET-04: a página explica quem fica fora e como cada número é contado', async () => {
    abrir(com(CHEIAS));
    expect(await screen.findByText(/Quem excluiu a conta sai de cadastros e ativação/)).toBeTruthy();
    expect(screen.getByText('Como cada número é contado')).toBeTruthy();
  });

  test('T2-O8 CA-M08: carregando, erro e "Tentar de novo"', async () => {
    let n = 0;
    abrir({
      'GET /api/v1/admin/metricas': () => {
        n += 1;
        return n === 1 ? respostaProblema(500, 'ERRO_INTERNO', 'x') : respostaJson(200, CHEIAS);
      },
    });
    expect((await screen.findAllByRole('status')).length).toBeGreaterThan(0);
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('table', { name: 'Cadastros' })).toBeTruthy();
  });
});
