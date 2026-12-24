import type { Pool } from '../../src/infra/postgres/pool';
import type { Fornecedor } from '../../src/modules/billing/domain/condicoes-de-venda';
import type { GatewayDePagamento } from '../../src/modules/billing/domain/gateway';
import { definirPlanoPadrao, pedir, restaurarCadastro } from './cadastro';
import { cadastroPronto, MailFalso } from './identity';
import { consultar, executar, obterBancoDeTeste } from './postgres';
import { relogioAjustavel } from './relogio';
import { criarModulosDeTeste, criarUsuarioDeTeste, emitirAccessToken, type UsuarioDeTeste } from './usuarios';

export const FORNECEDOR_DE_TESTE: Fornecedor = {
  nome: 'Extrato de Teste',
  documento: '00.000.000/0001-00',
  endereco: 'Rua de Teste, 1, Campo Grande/MS',
  contato: 'contato@teste.dev',
};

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
