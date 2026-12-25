import type { Logger } from 'pino';
import type { Conexao } from '../../src/infra/postgres/conexao';
import { UnitOfWorkPostgres } from '../../src/infra/postgres/unit-of-work';
import type { FaturaFechadaGateway } from '../../src/modules/ledger/application/fatura-gateways';
import { OnboardingPostgres } from '../../src/modules/registry/infra/onboarding-postgres';
import { ok } from '../../src/shared-kernel';
import { consultar, obterBancoDeTeste } from './postgres';
import { relogioAjustavel } from './relogio';
import { criarAppDeTeste, criarUsuarioDeTeste, emitirAccessToken } from './usuarios';

export const AGORA_LEDGER = '2026-12-07T15:00:00Z';

type Item = { id: number; nome: string };

/**
 * App completo sobre o PostgreSQL de teste, com um usuário com onboarding.
 * `comCredito` (padrão) cria o meio "C6 crédito" com fechamento 10.
 */
export async function montarLedger(
  opcoes: {
    comCredito?: boolean;
    faturaFechada?: (cx: Conexao, usuarioId: number) => FaturaFechadaGateway;
    logger?: Logger;
  } = {},
) {
  const { pool } = await obterBancoDeTeste();
  const relogio = relogioAjustavel(AGORA_LEDGER);
  const app = await criarAppDeTeste({
    relogio,
    ...(opcoes.faturaFechada ? { faturaFechada: opcoes.faturaFechada } : {}),
    ...(opcoes.logger ? { logger: opcoes.logger } : {}),
  });

  async function novoUsuario(nome: string) {
    const u = await criarUsuarioDeTeste(pool, { nome });
    const r = await new UnitOfWorkPostgres(pool).executar(async (cx) => {
      await new OnboardingPostgres().garantir(cx, u.id, u.nome);
      return ok(undefined);
    });
    if (!r.ok) throw r.erro;
    const token = await emitirAccessToken(u, relogio);
    const pedirEm =
      (alvo: Pick<typeof app, 'request'>) =>
      (metodo: string, caminho: string, corpo?: unknown, cabecalhos: Record<string, string> = {}) => {
        // FormData vai como multipart (o fetch monta o content-type com o boundary).
        const formulario = corpo instanceof FormData;
        return alvo.request(`/api/v1${caminho}`, {
          method: metodo,
          headers: {
            'X-Real-IP': '198.51.100.88',
            Authorization: `Bearer ${token}`,
            ...(corpo === undefined || formulario ? {} : { 'content-type': 'application/json' }),
            ...cabecalhos,
          },
          ...(corpo === undefined ? {} : { body: formulario ? corpo : JSON.stringify(corpo) }),
        });
      };
    const pedir = pedirEm(app);
    /** Outra instância da API sobre o mesmo banco: só ele resolve a corrida entre as duas. */
    const pedirNaOutraInstancia = async () => pedirEm(await criarAppDeTeste({ relogio }));
    const itens = async (caminho: string) =>
      ((await (await pedir('GET', caminho)).json()) as { itens: Item[] }).itens;
    const meios = await itens('/meios-pagamento');
    const categorias = await itens('/categorias');
    const responsaveis = await itens('/responsaveis');
    const contaPropria = (meios.find((m) => m.nome.startsWith('Conta própria')) as Item).id;
    const titular = (responsaveis[0] as Item).id;
    const mercado = (categorias.find((c) => c.nome === 'Mercado') as Item).id;
    const restaurantes = (categorias.find((c) => c.nome === 'Restaurantes') as Item).id;
    return { u, token, pedir, pedirNaOutraInstancia, contaPropria, titular, mercado, restaurantes };
  }

  const a = await novoUsuario('Ana Ledger');
  let credito = 0;
  if (opcoes.comCredito !== false) {
    const res = await a.pedir('POST', '/meios-pagamento', {
      nome: 'C6 crédito',
      tipo: 'CREDITO',
      diaFechamento: 10,
      diaVencimento: 17,
      emissor: 'C6',
    });
    credito = ((await res.json()) as Item).id;
  }

  const contar = async (sql: string, binds: Record<string, unknown> = {}) =>
    ((await consultar<{ N: number }>(pool, sql, binds))[0] as { N: number }).N;

  return { pool, relogio, app, novoUsuario, ...a, credito, contar };
}
