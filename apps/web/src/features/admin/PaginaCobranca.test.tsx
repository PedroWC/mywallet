import { describe, expect, test } from 'bun:test';
import type { CobrancaAdminDto, ConfiguracaoCobrancaDto } from '@extrato/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  criarFetchFalso,
  type RotasFalsas,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';

const CONFIG: ConfiguracaoCobrancaDto = {
  vendaAtiva: false,
  vendaEfetiva: false,
  diasTeste: 14,
  planoTesteId: null,
  diasCarencia: 7,
  faltas: ['GATEWAY', 'PRECO'],
  atualizadoEm: '2026-12-01T00:00:00Z',
};
const plano = (id: string, nome: string, extra: object = {}) => ({
  id,
  codigo: nome.toUpperCase(),
  nome,
  ativo: true,
  padrao: false,
  limites: {},
  funcionalidades: {},
  precoMensalCentavos: null,
  atualizadoEm: '2026-12-01T00:00:00Z',
  ...extra,
});
const PLANOS = {
  itens: [plano('1', 'Gratuito', { padrao: true }), plano('2', 'Pessoal', { precoMensalCentavos: 1990 })],
};
const cobranca = (id: string, extra: Partial<CobrancaAdminDto> = {}): CobrancaAdminDto => ({
  id,
  plano: 'Pessoal',
  meio: 'PIX',
  status: 'PAGA',
  valorCentavos: 1990,
  criadoEm: '2026-12-01T12:00:00Z',
  pagoEm: '2026-12-01T12:05:00Z',
  periodoInicio: null,
  periodoFim: null,
  link: null,
  usuario: { id: '7', nome: 'Ana' },
  observacao: null,
  divergencia: null,
  ...extra,
});

function abrir(rotas: RotasFalsas = {}, rota = '/mais/admin/cobranca') {
  const f = criarFetchFalso({
    'GET /api/v1/admin/cobranca': () => respostaJson(200, CONFIG),
    'GET /api/v1/admin/planos': () => respostaJson(200, PLANOS),
    'GET /api/v1/admin/cupons': () => respostaJson(200, { itens: [] }),
    'GET /api/v1/admin/cobrancas': () => respostaJson(200, { itens: [], proximo: null }),
    ...rotas,
  });
  renderizarComApp(undefined, { rota, fetch: f.fetch, sessaoInicial: sessaoDto('ADMIN') });
  return f;
}
const enviado = async (f: { chamadas: Request[] }, metodo: string) => {
  await waitFor(() => expect(f.chamadas.some((c) => c.method === metodo)).toBe(true));
  return f.chamadas.find((c) => c.method === metodo) as Request;
};

describe('T2-O7: Admin → Cobrança (B5, B6, C3)', () => {
  test('T2-O7 CA-D01: mostra o que falta e a recusa do servidor ao ligar a venda', async () => {
    const f = abrir({
      'PUT /api/v1/admin/cobranca': () =>
        respostaProblema(422, 'VENDA_INDISPONIVEL', 'Faltam condições para vender.'),
    });
    expect(await screen.findByText('Chaves do Mercado Pago')).toBeTruthy();
    fireEvent.click(screen.getByRole('switch', { name: /Venda de planos ligada/ }));
    fireEvent.change(screen.getByLabelText('Plano do teste grátis'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('Faltam condições para vender.')).toBeTruthy();
    expect(await (await enviado(f, 'PUT')).json()).toEqual({
      vendaAtiva: true,
      planoTesteId: 2,
      diasTeste: 14,
      diasCarencia: 7,
    });
  });

  test('T2-O7 CA-X01: valores fora da faixa são recusados antes de enviar', async () => {
    const f = abrir();
    fireEvent.change(await screen.findByLabelText('Dias de teste'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Dias de carência depois do vencimento'), {
      target: { value: '99' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByText('De 0 a 30 dias.')).toBeTruthy();
    expect(screen.getByLabelText('Dias de teste').getAttribute('aria-invalid')).toBe('true');
    expect(f.chamadas.some((c) => c.method === 'PUT')).toBe(false);
  });

  test('T2-O7 CA-T03: cria cupom com o código em maiúsculas e desativa um existente', async () => {
    const cupom = {
      id: '4',
      codigo: 'NATAL',
      dias: 30,
      validoAte: null,
      maxUsos: 10,
      usos: 3,
      ativo: true,
    };
    const f = abrir({
      'GET /api/v1/admin/cupons': () => respostaJson(200, { itens: [cupom] }),
      'POST /api/v1/admin/cupons': () => respostaJson(201, cupom),
      'PATCH /api/v1/admin/cupons/4': () => respostaJson(200, { ...cupom, ativo: false }),
    });
    expect(await screen.findByText('30 dias · 3 de 10 usos')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Código'), { target: { value: 'verao' } });
    fireEvent.change(screen.getByLabelText('Dias a mais'), { target: { value: '15' } });
    fireEvent.click(screen.getByRole('button', { name: 'Criar cupom' }));
    expect(await (await enviado(f, 'POST')).json()).toEqual({
      codigo: 'VERAO',
      dias: 15,
      validoAte: null,
      maxUsos: null,
    });
    fireEvent.click(screen.getByRole('switch', { name: /NATAL/ }));
    expect(await (await enviado(f, 'PATCH')).json()).toEqual({ ativo: false });
  });

  test('T2-O7 CA-H01: lista as cobranças com divergência, conta excluída, filtro e "Ver mais"', async () => {
    const f = abrir({
      'GET /api/v1/admin/cobrancas': (req) => {
        const q = new URL(req.url).searchParams;
        if (q.get('antesDe')) return respostaJson(200, { itens: [cobranca('1')], proximo: null });
        const itens = [cobranca('9', { usuario: null, divergencia: 'CONTA_EXCLUIDA' })];
        return respostaJson(200, { itens, proximo: '9' });
      },
    });
    const lista = await screen.findByRole('list', { name: 'Cobranças' });
    expect(within(lista).getByText('Conta excluída')).toBeTruthy();
    expect(within(lista).getByText(/a devolução foi pedida/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ver mais' }));
    expect(await screen.findByText('Ana')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Situação'), { target: { value: 'PAGA' } });
    await waitFor(() => expect(f.chamadas.some((c) => c.url.includes('status=PAGA'))).toBe(true));
  });

  test('T2-O7 CA-X01: erro ao carregar oferece tentar de novo; sem dados, diz que está vazio', async () => {
    abrir({ 'GET /api/v1/admin/cobranca': () => respostaProblema(500, 'ERRO_INTERNO', 'x') });
    expect(await screen.findByRole('button', { name: /Tentar de novo/ })).toBeTruthy();
    expect(await screen.findByText('Nenhuma cobrança.')).toBeTruthy();
    expect(await screen.findByText('Nenhum cupom criado.')).toBeTruthy();
  });

  test('T2-O7 CA-P01: registrar pagamento envia centavos e repete a mesma chave na nova tentativa', async () => {
    let tentativas = 0;
    const usuario = { id: '7', nome: 'Ana', email: 'ana@x.com', papel: 'USER', status: 'ATIVO' };
    const f = abrir(
      {
        'GET /api/v1/admin/usuarios': () =>
          respostaJson(200, { itens: [{ ...usuario, ultimoAcessoEm: null }] }),
        'POST /api/v1/admin/usuarios/7/pagamentos': () =>
          ++tentativas === 1
            ? respostaProblema(500, 'ERRO_INTERNO', 'Erro inesperado. Tente de novo.')
            : respostaJson(201, cobranca('1')),
      },
      '/mais/admin/usuarios',
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Ações de Ana' }));
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pagamento' }));
    const dialogo = await screen.findByRole('dialog', { name: 'Registrar pagamento de Ana' });
    const registrar = await within(dialogo).findByRole('button', { name: 'Registrar pagamento' });
    fireEvent.click(registrar);
    expect(await screen.findByText('Informe o valor, como 19,90.')).toBeTruthy();
    fireEvent.change(within(dialogo).getByLabelText('Valor recebido (R$)'), { target: { value: '19,90' } });
    fireEvent.click(registrar);
    await waitFor(() => expect(tentativas).toBe(1));
    await waitFor(() => expect((registrar as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(registrar);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const posts = f.chamadas.filter((c) => c.method === 'POST');
    expect(posts).toHaveLength(2);
    expect(new Set(posts.map((p) => p.headers.get('Idempotency-Key'))).size).toBe(1);
    expect(await posts[1]?.json()).toMatchObject({ planoId: 2, valorCentavos: 1990 });
  });
});
