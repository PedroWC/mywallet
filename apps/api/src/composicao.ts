import type { RotasV1 } from './infra/http/app';
import type { Conexao } from './infra/oracle/conexao';
import { criarModuloBudget } from './modules/budget/composicao';
import { criarModuloIdentity, type DepsModuloIdentity } from './modules/identity/composicao';
import { criarModuloImporting } from './modules/importing/composicao';
import type { FaturaFechadaGateway } from './modules/ledger/application/fatura-gateways';
import { criarModuloLedger } from './modules/ledger/composicao';
import { criarModuloRegistry } from './modules/registry/composicao';
import { criarModuloSettlement } from './modules/settlement/composicao';
import { criarGatewaysFatura, criarModuloStatement } from './modules/statement/composicao';

export type DepsModulos = Omit<DepsModuloIdentity, 'onboarding'> & {
  /** Substitui o gateway real de fatura fechada (testes). */
  faturaFechada?: (cx: Conexao, usuarioId: number) => FaturaFechadaGateway;
};

/** Raiz de composição: liga os módulos entre si (identity recebe o onboarding do registry; ledger, settlement, budget e importing, a consulta de cadastros; settlement, o consumo por responsável do ledger; budget, o total a receber do settlement; importing, o gravador do ledger; statement, o gateway de lançamentos do ledger; ledger, os gateways de fatura do statement). */
export function criarModulos(d: DepsModulos): { montarRotasV1(v1: RotasV1): void } {
  const registry = criarModuloRegistry({ pool: d.pool });
  const { faturaFechada, ...depsIdentity } = d;
  const identity = criarModuloIdentity({ ...depsIdentity, onboarding: registry.onboarding });
  const gatewaysFatura = criarGatewaysFatura();
  const ledger = criarModuloLedger({
    pool: d.pool,
    relogio: d.relogio,
    consultaCadastros: registry.consultaCadastros,
    faturaFechada: faturaFechada ?? gatewaysFatura.faturaFechada,
    vinculoFatura: gatewaysFatura.vinculoFatura,
  });
  const settlement = criarModuloSettlement({
    pool: d.pool,
    relogio: d.relogio,
    consultaCadastros: registry.consultaCadastros,
    consultaPorResponsavel: ledger.consultaPorResponsavel,
  });
  const budget = criarModuloBudget({
    pool: d.pool,
    relogio: d.relogio,
    consultaCadastros: registry.consultaCadastros,
    consultaAReceber: settlement.consultaAReceber,
  });
  const importing = criarModuloImporting({
    pool: d.pool,
    consultaCadastros: registry.consultaCadastros,
    gravadorDeImportados: ledger.gravadorDeImportados,
  });
  const statement = criarModuloStatement({
    pool: d.pool,
    relogio: d.relogio,
    consultaCadastros: registry.consultaCadastros,
    lancamentoGateway: ledger.lancamentoGateway,
  });
  return {
    montarRotasV1(v1) {
      identity.montarRotas(v1);
      registry.montarRotas(v1, identity.autenticado);
      ledger.montarRotas(v1, identity.autenticado);
      settlement.montarRotas(v1, identity.autenticado);
      budget.montarRotas(v1, identity.autenticado);
      importing.montarRotas(v1, identity.autenticado);
      statement.montarRotas(v1, identity.autenticado);
    },
  };
}
