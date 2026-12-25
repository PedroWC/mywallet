import { describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { type RotasFalsas, respostaJson, respostaProblema } from '../../../test/utilitarios';
import { abrirApp, ocioso, PREFS } from '../lancamentos/testes-lancamentos';

const MERCADO = { id: 5, nome: 'Mercado', grupoOrcamento: null, combustivel: false, ativo: true };
const CAMPO = 'Teto por mês (opcional)';

function abrir(rotas: RotasFalsas = {}, ligado = true) {
  return abrirApp('/mais/cadastros?aba=categorias', {
    'GET /api/v1/preferencias': () => respostaJson(200, { ...PREFS, tetoPorCategoria: ligado }),
    'GET /api/v1/categorias': () => respostaJson(200, { itens: [MERCADO] }),
    'PUT /api/v1/categorias/5': () => respostaJson(200, MERCADO),
    'GET /api/v1/tetos': () =>
      respostaJson(200, { itens: [{ categoriaId: 5, nome: 'Mercado', valor: 80000, desde: '2026-12' }] }),
    'PUT /api/v1/tetos/5': async (req) =>
      respostaJson(200, {
        categoriaId: 5,
        nome: 'Mercado',
        desde: '2026-12',
        ...((await req.json()) as object),
      }),
    ...rotas,
  });
}
type Chamadas = { chamadas: Request[] };
const escritas = (f: Chamadas) =>
  f.chamadas
    .filter((c) => c.method === 'PUT' || c.method === 'POST')
    .map((c) => `${c.method} ${new URL(c.url).pathname.replace('/api/v1', '')}`);
const corpoDe = async (f: Chamadas, caminho: string) =>
  JSON.parse(
    await (f.chamadas.findLast((c) => c.method !== 'GET' && c.url.endsWith(caminho)) as Request)
      .clone()
      .text(),
  );

const abrirMercado = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /Mercado/ }));
  return screen.findByRole('dialog');
};
const abrirNova = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Nova categoria' }));
  return screen.findByRole('dialog');
};
const campo = (d: HTMLElement) => within(d).findByLabelText(CAMPO) as Promise<HTMLInputElement>;
const salvar = (d: HTMLElement) => fireEvent.click(within(d).getByRole('button', { name: 'Salvar' }));
// Compara um booleano: se a folha ainda está aberta, o `expect` com o elemento imprimiria a árvore inteira.
const fechou = () => waitFor(() => expect(screen.queryByRole('dialog') === null).toBe(true));

describe('teto no formulário de categoria (RN-TET, S-19)', () => {
  test('TETO CA-01: com o recurso desligado, Categorias não menciona teto nem consulta os tetos', async () => {
    const f = abrir({}, false);
    const d = await abrirMercado();
    await ocioso();
    expect(screen.queryByText(/teto/i)).toBeNull();
    expect(within(d).queryByLabelText(/teto/i)).toBeNull();
    expect(f.chamadas.some((c) => c.url.includes('/tetos'))).toBe(false);
  });

  test('mostra o teto vigente com a ajuda ligada ao campo e grava o novo valor em centavos', async () => {
    const f = abrir();
    const d = await abrirMercado();
    const c = await campo(d);
    await waitFor(() => expect(c.value).toBe('800,00'));
    const ajuda = d.querySelector(`#${CSS.escape(c.getAttribute('aria-describedby') ?? '')}`);
    expect(ajuda?.textContent).toMatch(
      /^Vale de .+ de \d{4} em diante\. Deixe em branco para ficar sem teto\.$/,
    );
    fireEvent.change(c, { target: { value: '1.200,50' } });
    salvar(d);
    await fechou();
    expect(await corpoDe(f, '/tetos/5')).toEqual({ valor: 120050 });
    await ocioso();
  });

  test('em branco remove o teto (valor null)', async () => {
    const f = abrir();
    const d = await abrirMercado();
    const c = await campo(d);
    await waitFor(() => expect(c.value).toBe('800,00'));
    fireEvent.change(c, { target: { value: ' ' } });
    salvar(d);
    await fechou();
    expect(await corpoDe(f, '/tetos/5')).toEqual({ valor: null });
    await ocioso();
  });

  test('sem mexer no teto, ou deixando o mesmo valor, só a categoria é enviada', async () => {
    const f = abrir();
    const d = await abrirMercado();
    const c = await campo(d);
    await waitFor(() => expect(c.value).toBe('800,00'));
    fireEvent.change(c, { target: { value: '800' } });
    salvar(d);
    await fechou();
    expect(escritas(f)).toEqual(['PUT /categorias/5']);
    await ocioso();
  });

  test('TETO CA-06: valor zero, negativo ou ilegível mostra o erro no campo e nada é enviado', async () => {
    const f = abrir();
    const d = await abrirMercado();
    const c = await campo(d);
    await waitFor(() => expect(c.value).toBe('800,00'));
    for (const [texto, mensagem] of [
      ['0,00', 'Informe um valor maior que zero.'],
      ['-5', 'Informe um valor, como 800,00, ou deixe em branco.'],
      ['abc', 'Informe um valor, como 800,00, ou deixe em branco.'],
    ] as const) {
      fireEvent.change(c, { target: { value: texto } });
      salvar(d);
      expect((await within(d).findByText(mensagem)).getAttribute('role')).toBe('alert');
      expect(c.getAttribute('aria-invalid')).toBe('true');
    }
    expect(escritas(f)).toEqual([]);
    await ocioso();
  });

  test('se os tetos não carregarem, avisa, deixa tentar de novo e salvar a categoria não mexe no teto', async () => {
    let falhar = true;
    const f = abrir({
      'GET /api/v1/tetos': () =>
        falhar
          ? respostaJson(500, {})
          : respostaJson(200, {
              itens: [{ categoriaId: 5, nome: 'Mercado', valor: 80000, desde: '2026-12' }],
            }),
    });
    let d = await abrirMercado();
    await within(d).findByText('Não foi possível carregar o teto.');
    expect(within(d).queryByLabelText(CAMPO)).toBeNull();
    salvar(d);
    await fechou();
    expect(escritas(f)).toEqual(['PUT /categorias/5']);
    d = await abrirMercado();
    const tentar = await within(d).findByRole('button', { name: 'Tentar de novo' });
    falhar = false;
    fireEvent.click(tentar);
    const c = await campo(d);
    await waitFor(() => expect(c.value).toBe('800,00'));
    await ocioso();
  });

  const NOVA = { id: 9, nome: 'Pets', grupoOrcamento: null, combustivel: false, ativo: true };
  const comNova = (respostas: (() => Response)[]) => {
    const itens = [MERCADO];
    return {
      'GET /api/v1/categorias': () => respostaJson(200, { itens }),
      'POST /api/v1/categorias': () => {
        itens.push(NOVA);
        return respostaJson(201, NOVA);
      },
      'PUT /api/v1/categorias/9': async (req: Request) =>
        respostaJson(200, { ...NOVA, ...((await req.json()) as object) }),
      'PUT /api/v1/tetos/9': () => (respostas.shift() as () => Response)(),
    };
  };
  const gravou = () => respostaJson(200, { categoriaId: 9, nome: 'Pets', valor: 15000, desde: '2026-12' });
  const falhou = () => respostaProblema(500, 'ERRO_INTERNO', 'Falha.');

  test('categoria nova com teto: cria a categoria e depois define o teto', async () => {
    const f = abrir(comNova([gravou]));
    const d = await abrirNova();
    fireEvent.change(within(d).getByLabelText('Nome'), { target: { value: 'Pets' } });
    fireEvent.change(await campo(d), { target: { value: '150' } });
    salvar(d);
    await fechou();
    expect(escritas(f)).toEqual(['POST /categorias', 'PUT /tetos/9']);
    expect(await corpoDe(f, '/tetos/9')).toEqual({ valor: 15000 });
    await ocioso();
  });

  test('categoria nova sem teto é um pedido só', async () => {
    const f = abrir(comNova([]));
    const d = await abrirNova();
    fireEvent.change(within(d).getByLabelText('Nome'), { target: { value: 'Pets' } });
    salvar(d);
    await fechou();
    expect(escritas(f)).toEqual(['POST /categorias']);
    await ocioso();
  });

  test('se só o teto falhar, a folha vira edição da categoria criada e salvar de novo manda só o teto', async () => {
    const f = abrir(comNova([falhou, gravou]));
    const d = await abrirNova();
    fireEvent.change(within(d).getByLabelText('Nome'), { target: { value: 'Pets' } });
    fireEvent.change(await campo(d), { target: { value: '150' } });
    salvar(d);
    const aviso = 'Categoria criada, mas o teto não foi salvo. Tente de novo.';
    expect(await screen.findByText(aviso)).toBeTruthy();
    const edicao = await screen.findByRole('dialog', { name: 'Editar Pets' });
    expect((await campo(edicao)).value).toBe('150');
    expect((within(edicao).getByLabelText('Nome') as HTMLInputElement).value).toBe('Pets');
    salvar(edicao);
    await fechou();
    expect(escritas(f)).toEqual(['POST /categorias', 'PUT /tetos/9', 'PUT /tetos/9']);
    await ocioso();
  });

  test('depois da falha do teto, mudar o nome atualiza a categoria criada em vez de criar outra', async () => {
    const f = abrir(comNova([falhou, gravou]));
    const d = await abrirNova();
    fireEvent.change(within(d).getByLabelText('Nome'), { target: { value: 'Pets' } });
    fireEvent.change(await campo(d), { target: { value: '150' } });
    salvar(d);
    const edicao = await screen.findByRole('dialog', { name: 'Editar Pets' });
    fireEvent.change(within(edicao).getByLabelText('Nome'), { target: { value: 'Animais' } });
    salvar(edicao);
    await fechou();
    expect(escritas(f)).toEqual(['POST /categorias', 'PUT /tetos/9', 'PUT /categorias/9', 'PUT /tetos/9']);
    await ocioso();
  });

  test('a folha continua aberta mesmo se a lista não recarregar depois de criar', async () => {
    let quebrada = false;
    const rotas = comNova([falhou, gravou]);
    const f = abrir({
      ...rotas,
      'GET /api/v1/categorias': () =>
        quebrada ? respostaJson(500, {}) : respostaJson(200, { itens: [MERCADO] }),
      'POST /api/v1/categorias': () => {
        quebrada = true;
        return respostaJson(201, NOVA);
      },
    });
    const d = await abrirNova();
    fireEvent.change(within(d).getByLabelText('Nome'), { target: { value: 'Pets' } });
    fireEvent.change(await campo(d), { target: { value: '150' } });
    salvar(d);
    const edicao = await screen.findByRole('dialog', { name: 'Editar Pets' });
    salvar(edicao);
    await fechou();
    expect(escritas(f)).toEqual(['POST /categorias', 'PUT /tetos/9', 'PUT /tetos/9']);
    await ocioso();
  });
});
