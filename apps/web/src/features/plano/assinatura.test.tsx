import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  criarFetchFalso,
  type RotasFalsas,
  renderizarComApp,
  respostaJson,
  respostaProblema,
  sessaoDto,
} from '../../../test/utilitarios';
import { abrirApp, ocioso } from '../lancamentos/testes-lancamentos';
import { navegador } from './api';

const DIA = 86_400_000;
const emDias = (n: number) => new Date(Date.now() + n * DIA).toISOString();
const LINK_MP = 'https://www.mercadopago.com.br/checkout/1';

const PESSOAL = {
  id: '3',
  nome: 'Pessoal',
  precoMensalCentavos: 1990,
  limites: { etiquetas: 100 },
  funcionalidades: { tokenApi: true, relatorioAnual: true },
};
const GRATUITO = {
  id: '2',
  nome: 'Gratuito',
  precoMensalCentavos: null,
  limites: { etiquetas: 20, veiculos: 1 },
  funcionalidades: { tokenApi: false, relatorioAnual: true },
};
const VENDA = {
  vendaAtiva: true,
  diasTeste: 14,
  planos: [GRATUITO, PESSOAL],
  fornecedor: {
    nome: 'Loja Teste',
    documento: '00.000.000/0001-00',
    endereco: 'Rua A, 1',
    contato: 'oi@loja.dev',
  },
};
const SEM_VENDA = { vendaAtiva: false, diasTeste: null, planos: [], fornecedor: null };

const conta = (extra: object = {}) => ({
  plano: { codigo: 'GRATUITO', nome: 'Gratuito' },
  status: 'ATIVA',
  origem: 'PADRAO',
  cortesiaAte: null,
  testeAte: null,
  pagoAte: null,
  emCarencia: false,
  renovacaoCancelada: false,
  renovaSozinho: false,
  renovacao: null,
  funcionalidades: {},
  limites: { etiquetas: 20 },
  uso: { etiquetas: 1 },
  ...extra,
});
const paga = (extra: object = {}) =>
  conta({
    plano: { codigo: 'PESSOAL', nome: 'Pessoal' },
    origem: 'PAGA',
    pagoAte: emDias(20),
    renovacao: { planoId: '3', precoMensalCentavos: 1990 },
    ...extra,
  });
const cobranca = (extra: object = {}) => ({
  id: 'c1',
  plano: 'Pessoal',
  valorCentavos: 1990,
  meio: 'PIX',
  status: 'PAGA',
  criadoEm: emDias(-2),
  pagoEm: emDias(-2),
  periodoInicio: emDias(-2),
  periodoFim: emDias(28),
  link: null,
  ...extra,
});

const naoEncontrar = (r: RegExp) => expect(document.body.textContent ?? '').not.toMatch(r);
const titulo = (name: string | RegExp) => screen.queryByRole('heading', { name });

async function abrir(o: {
  plano?: object;
  venda?: object;
  cobrancas?: object[];
  proximo?: string | null;
  rotas?: RotasFalsas;
  rota?: string;
}) {
  const f = abrirApp(o.rota ?? '/mais/plano', {
    'GET /api/v1/eu/plano': () => respostaJson(200, o.plano ?? conta()),
    'GET /api/v1/planos': () => respostaJson(200, o.venda ?? VENDA),
    'GET /api/v1/eu/cobrancas': () =>
      respostaJson(200, { itens: o.cobrancas ?? [], proximo: o.proximo ?? null }),
    ...o.rotas,
  });
  await screen.findByRole('heading', { name: 'Meu plano' });
  await ocioso();
  return f;
}
const enviados = (f: { chamadas: Request[] }, fim: string) =>
  f.chamadas.filter((c) => c.method === 'POST' && c.url.endsWith(fim));

describe('T2-O7 Meu plano: contratar, cobranças e encerrar (B4, C1, C4)', () => {
  const irDeVerdade = navegador.ir;
  let destinos: string[] = [];
  beforeEach(() => {
    destinos = [];
    navegador.ir = (url) => void destinos.push(url);
  });
  afterEach(() => {
    navegador.ir = irDeVerdade;
  });

  test('T2-O7 CA-X03: com a venda desligada não há preço, contratação nem cupom', async () => {
    await abrir({ venda: SEM_VENDA });
    expect(titulo(/Assinar/)).toBeNull();
    expect(titulo('Tem um cupom?')).toBeNull();
    expect(titulo('Cobranças')).toBeNull();
    naoEncontrar(/R\$|Mercado Pago/);
  });

  test('T2-O7 CA-X01: assinar no cartão exige o e-mail, envia o plano e vai ao Mercado Pago', async () => {
    const f = await abrir({
      rotas: {
        'POST /api/v1/eu/assinatura/contratar': () =>
          respostaJson(200, { meio: 'CARTAO', link: LINK_MP, expiraEm: emDias(1) }),
      },
    });
    expect(titulo('Assinar o Pessoal')).toBeTruthy();
    const pagar = screen.getByRole('button', { name: 'Ir para o Mercado Pago' });
    fireEvent.click(pagar);
    const email = screen.getByLabelText('E-mail que você usa no Mercado Pago');
    await waitFor(() => expect(email.getAttribute('aria-invalid')).toBe('true'));
    expect(enviados(f, '/contratar')).toHaveLength(0);
    fireEvent.change(email, { target: { value: ' ana@exemplo.com ' } });
    fireEvent.click(pagar);
    await waitFor(() => expect(destinos).toEqual([LINK_MP]));
    expect(await enviados(f, '/contratar')[0]?.json()).toEqual({
      planoId: 3,
      meio: 'CARTAO',
      emailPagador: 'ana@exemplo.com',
    });
  });

  test('T2-O7 CA-X01: no Pix não pede e-mail; com o gateway fora, diz que nada foi cobrado', async () => {
    const f = await abrir({
      rotas: {
        'POST /api/v1/eu/assinatura/contratar': () =>
          respostaProblema(503, 'GATEWAY_INDISPONIVEL', 'Nada foi cobrado. Tente de novo em instantes.'),
      },
    });
    fireEvent.click(screen.getByRole('radio', { name: /Pix/ }));
    expect(screen.queryByLabelText('E-mail que você usa no Mercado Pago')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ir para o Mercado Pago' }));
    expect(await screen.findByText(/Nada foi cobrado/)).toBeTruthy();
    expect(await enviados(f, '/contratar')[0]?.json()).toEqual({ planoId: 3, meio: 'PIX' });
    expect(destinos).toEqual([]);
  });

  test('T2-O7 CA-G05: conta bloqueada, sem limite ou com cartão que renova não vê oferta', async () => {
    for (const plano of [
      conta({ status: 'SOMENTE_LEITURA' }),
      conta({ status: 'CANCELADA' }),
      conta({ limites: {} }),
      paga({ renovaSozinho: true, renovacao: null, pagoAte: emDias(3) }),
      paga({ pagoAte: emDias(20) }),
    ]) {
      await abrir({ plano });
      expect(titulo(/Assinar|Pagar mais/)).toBeNull();
      document.body.innerHTML = '';
    }
  });

  test('T2-O7 CA-G05: quem paga por Pix renova perto do fim, mesmo com a venda desligada', async () => {
    const f = await abrir({
      plano: paga({ pagoAte: emDias(5) }),
      venda: SEM_VENDA,
      cobrancas: [cobranca({ pagoEm: emDias(-25), criadoEm: emDias(-25) })],
      rotas: {
        'POST /api/v1/eu/assinatura/contratar': () =>
          respostaJson(200, { meio: 'PIX', link: LINK_MP, expiraEm: emDias(1) }),
      },
    });
    expect(titulo('Pagar mais um mês do Pessoal')).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /Cartão/ })).toBeNull();
    expect(titulo('Tem um cupom?')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ir para o Mercado Pago' }));
    await waitFor(() => expect(destinos).toEqual([LINK_MP]));
    expect(await enviados(f, '/contratar')[0]?.json()).toEqual({ planoId: 3, meio: 'PIX' });
  });

  test('T2-O7 CA-X02: na volta confere sozinho uma vez, espera a confirmação e deixa conferir de novo', async () => {
    let pago = false;
    const f = await abrir({
      rota: '/mais/plano?retorno=pagamento',
      rotas: {
        'GET /api/v1/eu/plano': () => respostaJson(200, pago ? paga() : conta()),
        'POST /api/v1/eu/assinatura/conferir': () => respostaJson(200, { aguardando: !pago }),
      },
    });
    expect(await screen.findByText('Aguardando confirmação do pagamento')).toBeTruthy();
    expect(enviados(f, '/conferir')).toHaveLength(1);
    pago = true;
    fireEvent.click(screen.getByRole('button', { name: 'Conferir agora' }));
    expect(await screen.findByText('Pagamento confirmado.')).toBeTruthy();
    expect(screen.queryByText('Aguardando confirmação do pagamento')).toBeNull();
  });

  test('T2-O7 CA-X02: Pix aberto oferece voltar ao Mercado Pago', async () => {
    await abrir({
      cobrancas: [
        cobranca({ status: 'PENDENTE', pagoEm: null, periodoInicio: null, periodoFim: null, link: LINK_MP }),
      ],
    });
    const link = await screen.findByRole('link', { name: 'Voltar ao Mercado Pago' });
    expect(link.getAttribute('href')).toBe(LINK_MP);
  });

  test('T2-O7 CA-H02: cancelar a renovação pede confirmação e avisa', async () => {
    const f = await abrir({
      plano: paga({ renovaSozinho: true, renovacao: null }),
      cobrancas: [cobranca({ meio: 'CARTAO', pagoEm: emDias(-20) })],
      rotas: { 'POST /api/v1/eu/assinatura/cancelar': () => respostaJson(204) },
    });
    expect(screen.queryByRole('button', { name: /Desistir/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Cancelar renovação/ }));
    expect(enviados(f, '/cancelar')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar renovação' }));
    await waitFor(() => expect(enviados(f, '/cancelar')).toHaveLength(1));
    expect(await screen.findByText('Renovação cancelada.')).toBeTruthy();
  });

  test('T2-O7 CA-H02: cartão autorizado sem período em vigor também pode ser cancelado', async () => {
    await abrir({ plano: conta({ renovaSozinho: true }) });
    expect(screen.getByRole('button', { name: /Cancelar renovação.*não será mais cobrado/ })).toBeTruthy();
    document.body.innerHTML = '';
    await abrir({
      plano: paga({ renovaSozinho: true, renovacao: null, pagoAte: emDias(-2), emCarencia: true }),
    });
    expect(screen.getByRole('button', { name: /Cancelar renovação.*termina agora/ })).toBeTruthy();
    naoEncontrar(/Você usa o plano até/);
  });

  test('COB CA-05: renovação pausada diz o que houve, deixa cancelar e não oferece contratar', async () => {
    const pausada = { podeCancelarRenovacao: true, renovacaoPausada: true };
    await abrir({ plano: paga({ ...pausada, renovacao: null, pagoAte: emDias(3) }) });
    expect(screen.getByText(/Renovação pausada pelo Mercado Pago/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Cancelar renovação/ })).toBeTruthy();
    document.body.innerHTML = '';
    // De volta ao Gratuito, com a assinatura ainda pausada lá.
    await abrir({ plano: conta(pausada) });
    expect(screen.getByText(/Renovação pausada pelo Mercado Pago/)).toBeTruthy();
    expect(titulo('Assinar o Pessoal')).toBeNull();
  });

  test('COB CA-07: renovação recusada diz até quando o plano vale', async () => {
    const pagoAte = emDias(3);
    await abrir({
      plano: paga({ pagoAte }),
      venda: SEM_VENDA,
      rotas: {
        'POST /api/v1/eu/assinatura/contratar': () =>
          respostaProblema(409, 'VENDA_INDISPONIVEL', 'A venda está indisponível.'),
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ir para o Mercado Pago' }));
    const dia = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Campo_Grande' }).format(
      new Date(pagoAte),
    );
    expect(
      await screen.findByText(`A renovação está indisponível agora. Seu plano vale até ${dia}.`),
    ).toBeTruthy();
  });

  test('T2-O7 CA-H03: desistir aparece até 7 dias do primeiro pagamento, e só então', async () => {
    const f = await abrir({
      plano: paga(),
      cobrancas: [cobranca()],
      rotas: { 'POST /api/v1/eu/assinatura/desistir': () => respostaJson(204) },
    });
    fireEvent.click(screen.getByRole('button', { name: /Desistir e receber de volta/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Desistir e receber de volta' }));
    await waitFor(() => expect(enviados(f, '/desistir')).toHaveLength(1));
    document.body.innerHTML = '';
    for (const [cobrancas, proximo] of [
      [[cobranca({ pagoEm: emDias(-8) })], null],
      [[cobranca()], '10'],
      [[cobranca({ meio: 'MANUAL' })], null],
      [[cobranca({ status: 'ESTORNADA' })], null],
    ] as const) {
      await abrir({ plano: paga(), cobrancas: [...cobrancas], proximo });
      expect(screen.queryByRole('button', { name: /Desistir/ })).toBeNull();
      document.body.innerHTML = '';
    }
  });

  test('T2-O7 CA-H01: "Ver mais" traz as cobranças antigas', async () => {
    await abrir({
      plano: paga(),
      rotas: {
        'GET /api/v1/eu/cobrancas': (r) =>
          respostaJson(
            200,
            r.url.includes('antesDe=10')
              ? { itens: [cobranca({ id: 'c0', status: 'ESTORNADA' })], proximo: null }
              : { itens: [cobranca()], proximo: '10' },
          ),
      },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ver mais' }));
    await waitFor(() => expect(document.body.textContent).toMatch(/Estornada|Devolvid/));
    expect(screen.queryByRole('button', { name: 'Ver mais' })).toBeNull();
  });

  test('T2-O7 CA-X01: comprar plano diferente do que está em teste avisa que os dias restantes acabam', async () => {
    const aviso = /encerra os dias grátis/;
    await abrir({
      plano: conta({ origem: 'TESTE', testeAte: emDias(9), plano: { codigo: 'X', nome: 'Outro' } }),
    });
    expect(screen.getByText(aviso)).toBeTruthy();
    document.body.innerHTML = '';
    await abrir({
      plano: conta({ origem: 'TESTE', testeAte: emDias(9), plano: { codigo: 'PESSOAL', nome: 'Pessoal' } }),
    });
    expect(screen.queryByText(aviso)).toBeNull();
  });

  test('T2-O7 CA-T03: sem plano de teste configurado, nenhum cupom valeria: o campo não aparece', async () => {
    await abrir({ venda: { ...VENDA, diasTeste: null } });
    expect(titulo('Assinar o Pessoal')).toBeTruthy();
    expect(titulo('Tem um cupom?')).toBeNull();
  });

  test('T2-O7 CA-T03: cupom inválido mostra o motivo; válido confirma', async () => {
    let valido = false;
    await abrir({
      rotas: {
        'POST /api/v1/eu/cupom': () =>
          valido ? respostaJson(204) : respostaProblema(422, 'CUPOM_INVALIDO', 'Este cupom não vale.'),
      },
    });
    fireEvent.change(screen.getByLabelText('Código do cupom'), { target: { value: 'bemvindo' } });
    const aplicar = screen.getByRole('button', { name: 'Aplicar' });
    fireEvent.click(aplicar);
    expect(await screen.findByText('Este cupom não vale.')).toBeTruthy();
    valido = true;
    fireEvent.click(aplicar);
    expect(await screen.findByText(/Seu teste ganhou mais dias/)).toBeTruthy();
  });

  test('T2-O7 CA-V08: carência, teste e renovação cancelada aparecem em texto', async () => {
    for (const [plano, texto] of [
      [paga({ pagoAte: emDias(-2), emCarencia: true }), /ainda não recebemos/],
      [paga({ renovacaoCancelada: true }), /A renovação está cancelada/],
      [conta({ origem: 'TESTE', testeAte: emDias(9) }), /Teste grátis até/],
    ] as const) {
      await abrir({ plano });
      expect(screen.getByText(texto)).toBeTruthy();
      document.body.innerHTML = '';
    }
  });
});

describe('T2-O7 página pública de planos (B4, D-13)', () => {
  const abrirPublica = (venda: () => Response) =>
    renderizarComApp(undefined, {
      rota: '/planos',
      fetch: criarFetchFalso({ 'GET /api/v1/planos': venda }).fetch,
      sessaoInicial: null,
    });

  test('T2-O7 CA-X01: compara os planos em tabela e diz quem vende', async () => {
    abrirPublica(() => respostaJson(200, VENDA));
    const tabela = await screen.findByRole('table', { name: 'Comparação entre os planos' });
    expect(within(tabela).getByRole('columnheader', { name: /Pessoal.*19,90 por mês/ })).toBeTruthy();
    expect(within(tabela).getByRole('row', { name: /Exportar seus dados Sim Sim/ })).toBeTruthy();
    expect(screen.getByText(/14 dias de teste grátis, sem cartão/)).toBeTruthy();
    expect(screen.getByText('00.000.000/0001-00')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'oi@loja.dev' }).getAttribute('href')).toBe('mailto:oi@loja.dev');
    naoEncontrar(/50\/30\/20/);
  });

  test('T2-O7 CA-X03: sem venda não mostra preço nem convite a criar conta', async () => {
    abrirPublica(() => respostaJson(200, SEM_VENDA));
    expect(await screen.findByText(/não está disponível agora/)).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Criar conta' })).toBeNull();
    naoEncontrar(/R\$/);
  });

  test('T2-O7 CA-X01: erro permite tentar de novo; a entrada só leva aos planos com a venda ligada', async () => {
    const { unmount } = abrirPublica(() => respostaProblema(500, 'ERRO_INTERNO', 'x'));
    expect(await screen.findByRole('button', { name: /Tentar de novo/ })).toBeTruthy();
    unmount();
    for (const venda of [VENDA, SEM_VENDA]) {
      const f = criarFetchFalso({ 'GET /api/v1/planos': () => respostaJson(200, venda) });
      const r = renderizarComApp(undefined, { rota: '/entrar', fetch: f.fetch, sessaoInicial: null });
      if (venda.vendaAtiva) {
        const link = await screen.findByRole('link', { name: 'Ver planos e preços' });
        expect(link.getAttribute('href')).toBe('/planos');
      } else {
        await waitFor(() => expect(f.chamadas.some((c) => c.url.endsWith('/planos'))).toBe(true));
        await screen.findByRole('heading', { name: 'Entrar' });
        expect(screen.queryByRole('link', { name: 'Ver planos e preços' })).toBeNull();
      }
      r.unmount();
    }
  });

  test('T2-O7 CA-F01: recurso fora do plano leva a Meu plano em vez de "Tentar de novo"', async () => {
    const f = criarFetchFalso({});
    const { EstadoConsulta } = await import('../../components/EstadoConsulta');
    const { ErroApi } = await import('../../lib/api');
    const erro = Object.assign(Object.create(ErroApi.prototype), {
      code: 'FUNCIONALIDADE_NAO_INCLUIDA',
      detail: 'Seu plano não inclui o relatório anual.',
    });
    renderizarComApp(
      <EstadoConsulta consulta={{ isError: true, error: erro } as never} vazio={{ mensagem: '' }}>
        {null}
      </EstadoConsulta>,
      { fetch: f.fetch, sessaoInicial: sessaoDto('USER') },
    );
    expect(screen.getByText('Seu plano não inclui o relatório anual.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Ver meu plano' }).getAttribute('href')).toBe('/mais/plano');
    expect(screen.queryByRole('button', { name: /Tentar de novo/ })).toBeNull();
  });
});
