import { describe, expect, test } from 'bun:test';
import { screen } from '@testing-library/react';
import { criarFetchFalso, renderizarComApp, respostaJson, sessaoDto } from '../../../test/utilitarios';
import { CHAVE_MODO_DISCRETO, ProvedorModoDiscreto } from '../../lib/modo-discreto';
import { ocioso } from '../lancamentos/testes-lancamentos';
import { ProjecaoDosMeses } from '../parcelas/ProjecaoDosMeses';
import { SugestoesDeFixo } from './SugestoesDeFixo';

const mes = {
  parcelas: 11247,
  fixosDespesa: 100000,
  fixosReceita: 500000,
  comprometido: 111247,
  sobra: 388753,
};

describe('T2-O2 CA-18: modo discreto nas telas novas', () => {
  test('projeção e sugestões não mostram valores com o modo discreto ligado; a projeção tem estado carregando', async () => {
    window.localStorage.setItem(CHAVE_MODO_DISCRETO, '1');
    const f = criarFetchFalso({
      'GET /api/v1/projecao': () =>
        respostaJson(200, { estimativa: true, meses: [{ competencia: '2026-12', ...mes }] }),
      'GET /api/v1/recorrencias/sugestoes': () =>
        respostaJson(200, {
          sugestoes: [
            {
              estabelecimento: 'Netflix',
              valorMediano: 4590,
              meses: [],
              categoriaId: null,
              meioPagamentoId: 1,
              responsavelId: 1,
              diaMes: 12,
            },
          ],
          aumentos: [
            {
              recorrenciaId: 5,
              descricao: 'Internet',
              valorAnterior: 10000,
              valorAtual: 11000,
              percentual: 10,
            },
          ],
        }),
    });
    renderizarComApp(
      <ProvedorModoDiscreto>
        <ProjecaoDosMeses />
        <SugestoesDeFixo aoCriar={() => {}} />
      </ProvedorModoDiscreto>,
      { fetch: f.fetch, sessaoInicial: sessaoDto('USER') },
    );
    expect(screen.getByRole('status')).toBeTruthy();
    const tabela = await screen.findByRole('table', { name: 'Quanto já está comprometido' });
    expect(tabela.textContent).not.toMatch(/\d{1,3}(\.\d{3})*,\d{2}/);
    const sugestao = await screen.findByText(/Netflix se repete/);
    expect(sugestao.textContent).not.toMatch(/45,90/);
    expect(screen.getByText(/Internet subiu 10%/).textContent).not.toMatch(/100,00|110,00/);
    window.localStorage.removeItem(CHAVE_MODO_DISCRETO);
    await ocioso();
  });
});
