import { describe, expect, test } from 'bun:test';
import { act, fireEvent, screen } from '@testing-library/react';
import { respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, ocioso } from '../lancamentos/testes-lancamentos';

const PREVIA_LIDA = {
  abas: [{ nome: 'Novembro26', competencia: '2026-11', linhas: 128 }],
  proprietarios: [
    { valor: 'C6', linhas: 120 },
    { valor: 'S', linhas: 3 },
    { valor: 'Mãe', linhas: 8 },
  ],
  contagem: { lidas: 131, aImportar: 0, jaImportadas: 0, ignoradas: 0, pendencias: 0, ambiguas: 0 },
  problemas: [],
};
const PREVIA = {
  ...PREVIA_LIDA,
  contagem: { lidas: 131, aImportar: 100, jaImportadas: 20, ignoradas: 3, pendencias: 5, ambiguas: 2 },
  problemas: [{ aba: 'Novembro26', linha: 12, motivo: 'DATA_INVALIDA' }],
};
const arquivoOk = () => new File(['x'], 'extrato.xlsx');
const posts = (f: { chamadas: Request[] }) => f.chamadas.filter((c) => c.method === 'POST');
const formDe = (r: Request | undefined) => (r as Request).clone().formData();

async function abrir(extra: Parameters<typeof abrirApp>[1] = {}) {
  const f = abrirApp('/mais/configuracoes/importar', {
    'POST /api/v1/importacoes/planilha/previa': () => respostaJson(200, PREVIA_LIDA),
    ...extra,
  });
  await screen.findByLabelText('Planilha (.xlsx)');
  await ocioso();
  return f;
}

async function ler(arquivo: File = arquivoOk()) {
  fireEvent.change(screen.getByLabelText('Planilha (.xlsx)'), { target: { files: [arquivo] } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Ler planilha' }));
  });
  await ocioso();
}

describe('PaginaImportarPlanilha (S-21)', () => {
  test('HU-25 #1: lê a planilha e lista os proprietários', async () => {
    const f = await abrir();
    await ler();
    expect(await screen.findByText('C6 · 120 linhas')).toBeTruthy();
    expect(screen.getByText('Mãe · 8 linhas')).toBeTruthy();
    const form = await formDe(posts(f)[0]);
    expect(form.get('arquivo')).toBeInstanceOf(File);
    expect(JSON.parse(form.get('mapeamento') as string).proprietarios).toEqual([]);
    expect((screen.getByLabelText('Palavras de receita') as HTMLInputElement).value).toContain('salario');
  });

  test('HU-25 #2: mapeia, ignora e vê a prévia com contadores e problemas', async () => {
    // a primeira chamada devolve a leitura; a segunda, a prévia
    let n = 0;
    const g = await abrirComSequencia(() => respostaJson(200, n++ === 0 ? PREVIA_LIDA : PREVIA));
    await ler();
    await screen.findByText('C6 · 120 linhas');
    fireEvent.change(screen.getByLabelText('Meio de C6'), { target: { value: '3' } });
    fireEvent.change(screen.getByLabelText('Quem de C6'), { target: { value: '1' } });
    fireEvent.click(screen.getByLabelText('Ignorar S'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ver prévia' }));
    });
    expect(await screen.findByText('Aba Novembro26, linha 12: Data inválida')).toBeTruthy();
    await ocioso();
    const m = JSON.parse((await formDe(posts(g)[1])).get('mapeamento') as string);
    expect(m.proprietarios).toContainEqual({
      valor: 'C6',
      meioPagamentoId: 3,
      responsavelId: 1,
      ignorar: false,
    });
    expect(m.proprietarios).toContainEqual({
      valor: 'S',
      meioPagamentoId: null,
      responsavelId: null,
      ignorar: true,
    });
    for (const r of ['Linhas lidas', 'A importar', 'Já importadas', 'Ignoradas', 'Pendências', 'Ambíguas'])
      expect(screen.getByText(r)).toBeTruthy();
    expect(screen.getByText('100')).toBeTruthy();
  });

  test('HU-25 #5: importar mostra o relatório e não duplica o envio', async () => {
    let n = 0;
    const g = await abrirComSequencia(() => respostaJson(200, n++ === 0 ? PREVIA_LIDA : PREVIA), {
      'POST /api/v1/importacoes/planilha': () =>
        respostaJson(201, { importacaoId: 9, importados: 0, jaImportados: 128, ignorados: 0, pendencias: 0 }),
    });
    await ler();
    await screen.findByText('C6 · 120 linhas');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ver prévia' }));
    });
    const botao = await screen.findByRole('button', { name: 'Importar' });
    await act(async () => {
      fireEvent.click(botao);
      fireEvent.click(botao);
    });
    expect(
      await screen.findByText('Importação concluída: 0 lançamentos importados, 128 já existiam.'),
    ).toBeTruthy();
    await ocioso();
    expect(posts(g).filter((c) => new URL(c.url).pathname === '/api/v1/importacoes/planilha')).toHaveLength(
      1,
    );
    expect(screen.getByRole('link', { name: 'Pendentes de classificação' })).toBeTruthy();
  });

  test('Importar desabilitado sem linhas a importar', async () => {
    await abrirComSequencia(() => respostaJson(200, PREVIA_LIDA));
    await ler();
    await screen.findByText('C6 · 120 linhas');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ver prévia' }));
    });
    await ocioso();
    expect((await screen.findByRole('button', { name: 'Importar' })).hasAttribute('disabled')).toBe(true);
  });

  test('arquivo de 6 MB é recusado no cliente, sem POST', async () => {
    const f = await abrir();
    await ler(new File([new Uint8Array(6 * 1024 * 1024)], 'grande.xlsx'));
    const msg = await screen.findByText('A planilha pode ter no máximo 5 MB.');
    expect(screen.getByLabelText('Planilha (.xlsx)').getAttribute('aria-describedby')).toBe(msg.id);
    expect(posts(f)).toHaveLength(0);
  });

  test('extensão diferente de .xlsx é recusada no cliente', async () => {
    const f = await abrir();
    await ler(new File(['x'], 'extrato.csv'));
    expect(await screen.findByText('O arquivo precisa ser uma planilha .xlsx.')).toBeTruthy();
    expect(posts(f)).toHaveLength(0);
  });

  test('422 PLANILHA_SEM_ABAS vira alerta com o detail', async () => {
    await abrir({
      'POST /api/v1/importacoes/planilha/previa': () =>
        respostaProblema(422, 'PLANILHA_SEM_ABAS', 'Nenhuma aba mensal reconhecida na planilha.'),
    });
    await ler();
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Nenhuma aba mensal reconhecida na planilha.',
    );
  });

  test('S-20 tem o link para importar planilha', async () => {
    abrirApp('/mais/configuracoes');
    await screen.findByLabelText('Tolerância de dias na conferência');
    await ocioso();
    const link = await screen.findByRole('link', { name: 'Importar planilha' });
    expect(link.getAttribute('href')).toBe('/mais/configuracoes/importar');
  });
});

async function abrirComSequencia(previa: () => Response, extra: Parameters<typeof abrirApp>[1] = {}) {
  const g = abrirApp('/mais/configuracoes/importar', {
    'POST /api/v1/importacoes/planilha/previa': previa,
    ...extra,
  });
  await screen.findByLabelText('Planilha (.xlsx)');
  await ocioso();
  return g;
}
