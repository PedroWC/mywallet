import type { ContadorDeTaxa } from './application/contador-de-taxa';
import type { DadosDoUsuarioDoModulo } from './application/dados-do-usuario';
import type { RotasV1 } from './infra/http/app';
import type { Conexao } from './infra/postgres/conexao';
import { ContadorDeTaxaPostgres } from './infra/postgres/contador-de-taxa-postgres';
import { GuardaDeCotaPostgres } from './infra/postgres/guarda-de-cota-postgres';
import type { Pool } from './infra/postgres/pool';
import {
  type ConfiguracaoDoAmbiente,
  cobrancaDaConta,
  configuracaoDoAmbiente,
  criarModuloBilling,
  dadosDoUsuario as dadosBilling,
  type ModuloBilling,
} from './modules/billing/composicao';
import { criarModuloBudget, dadosDoUsuario as dadosBudget } from './modules/budget/composicao';
import {
  catalogoDePlanos,
  criarModuloIdentity,
  type DepsModuloIdentity,
  removerContaPorId as removerContaIdentity,
  vigenciaDaAssinatura,
} from './modules/identity/composicao';
import { criarModuloImporting, dadosDoUsuario as dadosImporting } from './modules/importing/composicao';
import type { FaturaFechadaGateway } from './modules/ledger/application/fatura-gateways';
import {
  criarModuloLedger,
  dadosDoUsuario as dadosLedger,
  leituraParaLembretes as leituraLedger,
} from './modules/ledger/composicao';
import { criarModuloLembretes, type ModuloLembretes, portasDeLembrete } from './modules/lembretes/composicao';
import {
  criarModuloRegistry,
  dadosDoUsuario as dadosRegistry,
  leituraParaLembretes as leituraRegistry,
} from './modules/registry/composicao';
import { criarModuloSettlement, dadosDoUsuario as dadosSettlement } from './modules/settlement/composicao';
import {
  criarGatewaysFatura,
  criarModuloStatement,
  dadosDoUsuario as dadosStatement,
  leituraParaLembretes as leituraStatement,
} from './modules/statement/composicao';
import { criarModuloTelemetria } from './modules/telemetria/composicao';
import { type Relogio, relogioDoSistema } from './shared-kernel';

export type DepsModulos = Omit<
  DepsModuloIdentity,
  'onboarding' | 'cobranca' | 'dadosDoUsuario' | 'guarda' | 'contador'
> & {
  /** Substitui o contador em PostgreSQL (testes: cada app com a própria cota). */
  contador?: ContadorDeTaxa;
  /** Substitui o gateway real de fatura fechada (testes). */
  faturaFechada?: (cx: Conexao, usuarioId: number) => FaturaFechadaGateway;
  /** Substitui as portas de dados dos módulos (testes de rollback da exclusão de conta). */
  dadosDoUsuario?: readonly DadosDoUsuarioDoModulo<Conexao>[];
  /** Substitui gateway e fornecedor vindos do ambiente (testes). */
  cobranca?: ConfiguracaoDoAmbiente;
};

const portasDoIdentity = { vigencia: vigenciaDaAssinatura, planos: catalogoDePlanos };

/** T2-O7: o que o `identity` usa da cobrança. */
export const cobrancaDasContas = () => cobrancaDaConta(portasDoIdentity);

/** Lembretes de vencimento: cartões do `registry`, datas do `statement`, fixos e uso do `ledger` (RN-LEM). */
export const portasDosLembretes = () =>
  portasDeLembrete({ ...leituraRegistry, ...leituraStatement, ...leituraLedger });

/**
 * Portas de exportação/remoção dos módulos financeiros, na **ordem de remoção** (filhos antes dos
 * pais): billing (cancela no gateway e desvincula as cobranças), statement, settlement, ledger, importing, budget, registry. A ordem é obrigatória: as FKs
 * entre tabelas financeiras não têm CASCADE (a Task 8 traz o teste da remoção).
 */
export function dadosDoUsuarioDosModulos(
  relogio: Relogio = relogioDoSistema(),
): DadosDoUsuarioDoModulo<Conexao>[] {
  return [
    dadosBilling(relogio),
    dadosStatement(),
    dadosSettlement(),
    dadosLedger(),
    dadosImporting(),
    dadosBudget(),
    dadosRegistry(),
  ];
}

/**
 * Remove a conta e todos os dados dela pelo caminho único de remoção (RF-CFG-03); `false` se não existe.
 * Só para scripts (limpeza do e2e): sem reautenticação nem regra do último admin; não importe de `http/`.
 */
export function removerContaPorId(pool: Pool, usuarioId: number): Promise<boolean> {
  return removerContaIdentity(pool, usuarioId, dadosDoUsuarioDosModulos());
}

/** Raiz de composição: liga os módulos entre si (identity recebe o onboarding do registry; ledger, settlement, budget e importing, a consulta de cadastros; settlement, o consumo por responsável do ledger; budget, o total a receber do settlement; importing, o gravador do ledger; statement, o gateway de lançamentos do ledger; ledger, os gateways de fatura do statement). */
export function criarModulos(d: DepsModulos): {
  montarRotasV1(v1: RotasV1): void;
  /** Rotinas da cobrança: quem sobe o processo as agenda. */
  cobranca: Pick<ModuloBilling, 'processarFila' | 'conferirTudo' | 'avisar' | 'agendar'>;
  /** Lembretes de vencimento (RN-LEM): quem sobe o processo os agenda. */
  lembretes: ModuloLembretes;
} {
  // ADR-18: uma só guarda de cota para todos os módulos.
  const guarda = new GuardaDeCotaPostgres(d.relogio);
  const registry = criarModuloRegistry({
    pool: d.pool,
    relogio: d.relogio,
    guarda,
    temSmtp: () => d.mail.disponivel,
  });
  const {
    faturaFechada,
    dadosDoUsuario,
    cobranca,
    contador = new ContadorDeTaxaPostgres(d.pool),
    ...depsIdentity
  } = d;
  const gatewaysFatura = criarGatewaysFatura();
  const ledger = criarModuloLedger({
    pool: d.pool,
    relogio: d.relogio,
    consultaCadastros: registry.consultaCadastros,
    guarda,
    faturaFechada: faturaFechada ?? gatewaysFatura.faturaFechada,
    vinculoFatura: gatewaysFatura.vinculoFatura,
  });
  const settlement = criarModuloSettlement({
    pool: d.pool,
    relogio: d.relogio,
    consultaCadastros: registry.consultaCadastros,
    consultaPorResponsavel: ledger.consultaPorResponsavel,
    guarda,
  });
  const budget = criarModuloBudget({
    pool: d.pool,
    relogio: d.relogio,
    consultaCadastros: registry.consultaCadastros,
    consultaAReceber: settlement.consultaAReceber,
    guarda,
  });
  const importing = criarModuloImporting({
    pool: d.pool,
    consultaCadastros: registry.consultaCadastros,
    gravadorDeImportados: ledger.gravadorDeImportados,
    relogio: d.relogio,
    guarda,
    contador,
  });
  const statement = criarModuloStatement({
    pool: d.pool,
    relogio: d.relogio,
    consultaCadastros: registry.consultaCadastros,
    lancamentoGateway: ledger.lancamentoGateway,
    guarda,
    contador,
  });
  // Por último: identity recebe as portas de dados dos módulos financeiros.
  const identity = criarModuloIdentity({
    ...depsIdentity,
    guarda,
    contador,
    onboarding: registry.onboarding,
    cobranca: cobrancaDasContas(),
    dadosDoUsuario: dadosDoUsuario ?? dadosDoUsuarioDosModulos(d.relogio),
  });
  const billing = criarModuloBilling({
    ...portasDoIdentity,
    ...(cobranca ?? configuracaoDoAmbiente(d.ambiente, d.logger)),
    pool: d.pool,
    relogio: d.relogio,
    logger: d.logger,
    contador,
    mail: d.mail,
    faltaAceite: identity.faltaAceite,
    temTermos: identity.temTermos,
    appUrl: d.ambiente.APP_URL,
  });
  const lembretes = criarModuloLembretes({
    pool: d.pool,
    relogio: d.relogio,
    mail: d.mail,
    logger: d.logger,
    portas: portasDosLembretes(),
    appUrl: d.ambiente.APP_URL,
  });
  const telemetria = criarModuloTelemetria({
    pool: depsIdentity.pool,
    logger: depsIdentity.logger,
    contador,
  });
  return {
    cobranca: billing,
    lembretes,
    montarRotasV1(v1) {
      identity.montarRotas(v1);
      billing.montarRotas(v1, identity);
      telemetria.montarRotas(v1);
      registry.montarRotas(v1, identity.autenticado);
      ledger.montarRotas(v1, identity.autenticado, identity.autenticadoPorToken);
      settlement.montarRotas(v1, identity.autenticado);
      budget.montarRotas(v1, identity.autenticado);
      importing.montarRotas(v1, identity.autenticado);
      statement.montarRotas(v1, identity.autenticado);
    },
  };
}
