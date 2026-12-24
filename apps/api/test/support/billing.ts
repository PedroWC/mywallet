import { createHmac } from 'node:crypto';
import type { Pool } from '../../src/infra/postgres/pool';
import type { Fornecedor } from '../../src/modules/billing/domain/condicoes-de-venda';
import type { GatewayDePagamento } from '../../src/modules/billing/domain/gateway';
import { GatewayMercadoPago } from '../../src/modules/billing/infra/mercado-pago';
import { definirPlanoPadrao, pedir, restaurarCadastro } from './cadastro';
import { cadastroPronto, MailFalso } from './identity';
import { iniciarMercadoPagoFalso, TOKEN_FALSO } from './mercado-pago-falso';
import { consultar, executar, obterBancoDeTeste } from './postgres';
import { relogioAjustavel } from './relogio';
import { criarModulosDeTeste, criarUsuarioDeTeste, emitirAccessToken, type UsuarioDeTeste } from './usuarios';

export const FORNECEDOR_DE_TESTE: Fornecedor = {
  nome: 'Extrato de Teste',
  documento: '00.000.000/0001-00',
  endereco: 'Rua de Teste, 1, Campo Grande/MS',
  contato: 'contato@teste.dev',
};

export const SEGREDO_DO_WEBHOOK = 'w'.repeat(40);

/** Gateway que recusa qualquer chamada: prova que o caminho testado não fala com ele. */
export const gatewayProibido = new Proxy({} as GatewayDePagamento, {
  get: (_alvo, nome) => () => Promise.reject(new Error(`chamada inesperada ao gateway: ${String(nome)}`)),
});

/** Padrão GRATUITO (com limites) e PESSOAL a R$ 19,90, como a D-13 exige. */
export async function prepararCatalogo(pool: Pool): Promise<{ gratuito: number; pessoal: number }> {
  await definirPlanoPadrao(pool, 'GRATUITO');
  await executar(pool, "UPDATE plano SET preco_mensal = 19.90 WHERE codigo = 'PESSOAL'", {});
  const ids = await consultar<{ ID: number; CODIGO: string }>(pool, 'SELECT id, codigo FROM plano', {});
  const id = (codigo: string) => ids.find((p) => p.CODIGO === codigo)?.ID as number;
  return { gratuito: id('GRATUITO'), pessoal: id('PESSOAL') };
}

/** Desfaz o que os testes de cobrança mudam no banco compartilhado. */
export async function restaurarCobranca(pool: Pool): Promise<void> {
  await restaurarCadastro(pool);
  await executar(pool, "UPDATE plano SET preco_mensal = NULL, funcionalidades = '{}'", {});
  await configurar(pool, { venda_ativa: false, dias_teste: 14, plano_teste_id: null, dias_carencia: 7 });
  await executar(pool, 'DELETE FROM evento_gateway', {});
  await executar(pool, 'DELETE FROM tarefa_gateway', {});
}

export async function configurar(
  pool: Pool,
  c: Partial<{
    venda_ativa: boolean;
    dias_teste: number;
    plano_teste_id: number | null;
    dias_carencia: number;
  }>,
): Promise<void> {
  for (const [coluna, valor] of Object.entries(c)) {
    await executar(pool, `UPDATE configuracao_cobranca SET ${coluna} = :v`, { v: valor });
  }
}

export type SituacaoDaConta = {
  PLANO: string;
  ORIGEM: string;
  GRATIS_ATE: Date | null;
  PAGO_ATE: Date | null;
  FIM_EM: Date | null;
};

const INICIO = '2026-03-10T15:00:00Z';

/** App com a cobrança configurada (gateway dado, fornecedor e termos) e relógio ajustável. */
export async function montarCobranca(
  o: { gateway?: GatewayDePagamento | null; fornecedor?: Fornecedor | null; inicio?: string } = {},
) {
  const { pool } = await obterBancoDeTeste();
  const planos = await prepararCatalogo(pool);
  const relogio = relogioAjustavel(o.inicio ?? INICIO);
  const mail = new MailFalso();
  const { app, modulos } = await criarModulosDeTeste({
    relogio,
    mail,
    cadastro: cadastroPronto(),
    cobranca: {
      gateway: o.gateway === undefined ? gatewayProibido : o.gateway,
      segredoDoWebhook: SEGREDO_DO_WEBHOOK,
      fornecedor: o.fornecedor === undefined ? FORNECEDOR_DE_TESTE : o.fornecedor,
    },
  });
  const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
  /** O token vale 15 min no relógio ajustável: emite um a cada pedido. */
  const como = async (
    u: UsuarioDeTeste,
    metodo: string,
    caminho: string,
    corpo?: unknown,
    cabecalhos: Record<string, string> = {},
  ) =>
    pedir(app, metodo, caminho, {
      token: await emitirAccessToken(u, relogio),
      cabecalhos,
      ...(corpo === undefined ? {} : { corpo }),
    });
  const conta = async (u: UsuarioDeTeste): Promise<SituacaoDaConta> => {
    const [l] = await consultar<SituacaoDaConta>(
      pool,
      `SELECT p.codigo AS plano, a.origem, a.gratis_ate, a.pago_ate, a.fim_em
         FROM assinatura a JOIN plano p ON p.id = a.plano_id WHERE a.usuario_id = :u`,
      { u: u.id },
    );
    return l as SituacaoDaConta;
  };
  const aceitarTermos = (u: UsuarioDeTeste) =>
    executar(
      pool,
      `INSERT INTO aceite_termos (usuario_id, tipo, versao) VALUES (:u, 'TERMOS', 'v1'), (:u, 'PRIVACIDADE', 'v1')`,
      { u: u.id },
    );
  const pessoa = async () => {
    const u = await criarUsuarioDeTeste(pool);
    await aceitarTermos(u);
    return u;
  };
  /** Pagamento manual, o jeito mais curto de pôr uma conta em dia. */
  const pagar = (u: UsuarioDeTeste, corpo: object = {}, chave: string = crypto.randomUUID()) =>
    como(
      admin,
      'POST',
      `/admin/usuarios/${u.id}/pagamentos`,
      { planoId: planos.pessoal, valorCentavos: 1990, recebidoEm: relogio.agora().toISOString(), ...corpo },
      { 'Idempotency-Key': chave },
    );
  return { pool, app, modulos, relogio, mail, planos, admin, como, conta, pessoa, pagar };
}

/** A mesma montagem, com a venda ligada e o adaptador real falando com o Mercado Pago falso. */
export async function montarVenda(o: { inicio?: string; appUrl?: string; prazoMs?: number } = {}) {
  const inicio = relogioAjustavel(o.inicio ?? INICIO);
  let agora = () => inicio.agora();
  const mp = iniciarMercadoPagoFalso({ agora: () => agora() });
  const m = await montarCobranca({
    ...o,
    gateway: new GatewayMercadoPago({
      token: TOKEN_FALSO,
      url: mp.url,
      appUrl: o.appUrl ?? 'https://extrato.teste.dev',
      prazoMs: o.prazoMs ?? 2_000,
    }),
  });
  agora = () => m.relogio.agora();
  await configurar(m.pool, { venda_ativa: true });

  /** Aviso do gateway: assinado sobre o id da URL, como o real. O corpo não vale nada. */
  const avisar = async (
    tipo: string,
    recursoId: string | number,
    a: { requisicaoId?: string; assinatura?: string | null; corpo?: unknown } = {},
  ) => {
    const req = a.requisicaoId ?? crypto.randomUUID();
    const ts = String(m.relogio.agora().getTime());
    const v1 = createHmac('sha256', SEGREDO_DO_WEBHOOK)
      .update(`id:${String(recursoId).toLowerCase()};request-id:${req};ts:${ts};`)
      .digest('hex');
    const assinatura = a.assinatura === undefined ? `ts=${ts},v1=${v1}` : a.assinatura;
    const url = `/webhooks/mercado-pago?data.id=${encodeURIComponent(recursoId)}&type=${tipo}`;
    return m.app.request(`/api/v1${url}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-request-id': req,
        ...(assinatura === null ? {} : { 'x-signature': assinatura }),
      },
      body: JSON.stringify(a.corpo ?? {}),
    });
  };
  const fila = () => m.modulos.cobranca.processarFila();
  const avisarEProcessar = async (tipo: string, recursoId: string | number) => {
    const r = await avisar(tipo, recursoId);
    await fila();
    return r.status;
  };
  const contratar = (u: UsuarioDeTeste, meio: 'CARTAO' | 'PIX', corpo: object = {}) =>
    m.como(u, 'POST', '/eu/assinatura/contratar', {
      planoId: m.planos.pessoal,
      meio,
      ...(meio === 'CARTAO' ? { emailPagador: 'pagador@teste.dev' } : {}),
      ...corpo,
    });
  const cobrancas = (u: UsuarioDeTeste) =>
    consultar<{
      ID: number;
      REFERENCIA: string;
      STATUS: string;
      MEIO: string;
      DIVERGENCIA: string | null;
      GATEWAY_PAGAMENTO_ID: string | null;
      PERIODO_INICIO: Date | null;
      PERIODO_FIM: Date | null;
    }>(
      m.pool,
      `SELECT id, referencia, status, meio, divergencia, gateway_pagamento_id, periodo_inicio, periodo_fim
         FROM cobranca WHERE usuario_id = :u ORDER BY id`,
      { u: u.id },
    );
  const assinaturas = (u: UsuarioDeTeste) =>
    consultar<{ ID: number; STATUS: string; PREAPPROVAL_ID: string | null; REFERENCIA: string }>(
      m.pool,
      'SELECT id, status, preapproval_id, referencia FROM assinatura_gateway WHERE usuario_id = :u ORDER BY id',
      { u: u.id },
    );
  const tarefas = () =>
    consultar<{ TIPO: string; ALVO: string; CONCLUIDA_EM: Date | null; ERRO: string | null }>(
      m.pool,
      'SELECT tipo, alvo, concluida_em, erro FROM tarefa_gateway ORDER BY id',
      {},
    );
  const eventos = () =>
    consultar<{ TIPO: string; RECURSO_ID: string; STATUS: string; ERRO: string | null; AVISOS: number }>(
      m.pool,
      'SELECT tipo, recurso_id, status, erro, avisos FROM evento_gateway ORDER BY id',
      {},
    );
  /** Pix do link ao pagamento confirmado. */
  const pagarPix = async (u: UsuarioDeTeste) => {
    await contratar(u, 'PIX');
    const c = (await cobrancas(u)).at(-1);
    const p = mp.pagarPix(c?.REFERENCIA as string);
    await avisarEProcessar('payment', p.id);
    return p;
  };
  /** Cartão autorizado, com o primeiro mês cobrado e confirmado. */
  const assinarNoCartao = async (u: UsuarioDeTeste) => {
    await contratar(u, 'CARTAO');
    const id = (await assinaturas(u)).at(-1)?.PREAPPROVAL_ID as string;
    mp.autorizar(id);
    await avisarEProcessar('subscription_preapproval', id);
    const { pagamento, fatura } = mp.cobrarCartao(id);
    await avisarEProcessar('subscription_authorized_payment', fatura.id);
    return { id, pagamento };
  };
  const excluir = (u: UsuarioDeTeste) => m.como(u, 'POST', '/auth/conta/excluir', { senha: u.senha });
  return {
    ...m,
    mp,
    excluir,
    avisar,
    avisarEProcessar,
    fila,
    contratar,
    cobrancas,
    assinaturas,
    tarefas,
    eventos,
    pagarPix,
    assinarNoCartao,
  };
}
