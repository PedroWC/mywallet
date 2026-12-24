import type { MiddlewareHandler } from 'hono';
import type { Logger } from 'pino';
import type { CatalogoDePlanos } from '../../application/catalogo-de-planos';
import type { CobrancaDaConta } from '../../application/cobranca-da-conta';
import type { ContadorDeTaxa } from '../../application/contador-de-taxa';
import type { DadosDoUsuarioDoModulo } from '../../application/dados-do-usuario';
import type { MailSender } from '../../application/mail';
import type { VigenciaDaAssinatura } from '../../application/vigencia-da-assinatura';
import type { Ambiente } from '../../config/ambiente';
import type { RotasV1 } from '../../infra/http/app';
import { criarChaveDoIp } from '../../infra/http/ip';
import { limitarTaxa } from '../../infra/http/limite-de-taxa';
import { AuditorPostgres } from '../../infra/postgres/auditor-postgres';
import type { Conexao } from '../../infra/postgres/conexao';
import type { Pool } from '../../infra/postgres/pool';
import { UnitOfWorkPostgres } from '../../infra/postgres/unit-of-work';
import type { Relogio } from '../../shared-kernel';
import {
  ConfigurarCobranca,
  ConsultarConfiguracaoDeCobranca,
  ConsultarPlanosPublicos,
} from './application/configurar-cobranca';
import type { DepsBilling } from './application/deps';
import { ListarCobrancasAdmin, ListarMinhasCobrancas } from './application/listar-cobrancas';
import { RegistrarPagamentoManual } from './application/registrar-pagamento-manual';
import {
  AlterarCupom,
  AplicarCupom,
  CriarCupom,
  iniciarTeste,
  ListarCupons,
} from './application/teste-e-cupom';
import type { Fornecedor } from './domain/condicoes-de-venda';
import type { GatewayDePagamento } from './domain/gateway';
import { rotasBilling } from './http/rotas';
import { DadosBillingPostgres } from './infra/dados-billing-postgres';
import { criarRepositoriosBilling } from './infra/repositorios-postgres';

/** Portas do `identity`, dono de `assinatura` e do catálogo de planos. */
export type PortasDoIdentity = {
  vigencia: (cx: Conexao) => VigenciaDaAssinatura;
  planos: (cx: Conexao) => CatalogoDePlanos;
};

/** Gateway e quem vende; `null` = não configurado, e a venda não liga (D-13). */
export type ConfiguracaoDoAmbiente = { gateway: GatewayDePagamento | null; fornecedor: Fornecedor | null };

export type DepsModuloBilling = PortasDoIdentity &
  ConfiguracaoDoAmbiente & {
    pool: Pool;
    relogio: Relogio;
    logger: Logger;
    contador: ContadorDeTaxa;
    mail: MailSender;
    faltaAceite: (cx: Conexao, usuarioId: number) => Promise<boolean>;
    temTermos: boolean;
  };

export type ModuloBilling = {
  montarRotas(v1: RotasV1, guardas: { autenticado: MiddlewareHandler; admin: MiddlewareHandler }): void;
};

const QUINZE_MIN_MS = 15 * 60_000;
const UMA_HORA_MS = 60 * 60_000;

export function configuracaoDoAmbiente(a: Ambiente): ConfiguracaoDoAmbiente {
  const { FORNECEDOR_NOME: nome, FORNECEDOR_DOCUMENTO: documento, FORNECEDOR_ENDERECO: endereco } = a;
  const contato = a.TERMOS_CONTATO;
  return {
    gateway: null,
    fornecedor: nome && documento && endereco && contato ? { nome, documento, endereco, contato } : null,
  };
}

/** O que o `identity` usa da cobrança, na própria transação. */
export function cobrancaDaConta(portas: PortasDoIdentity): CobrancaDaConta<Conexao> {
  const deps = { ...portas, repos: criarRepositoriosBilling };
  return {
    iniciarTeste: (cx, usuarioId, agora) => iniciarTeste(deps, cx, usuarioId, agora),
    renovaSozinho: async (cx, usuarioId) =>
      (await criarRepositoriosBilling(cx).assinaturas.viva(usuarioId))?.status === 'AUTORIZADA',
  };
}

export function criarModuloBilling(d: DepsModuloBilling): ModuloBilling {
  // Sem cota: conta bloqueada também consulta e cancela (decisão 18).
  const uow = new UnitOfWorkPostgres(d.pool);
  const auditor = (cx: Conexao) => new AuditorPostgres(cx);
  const deps: DepsBilling<Conexao> = {
    repos: criarRepositoriosBilling,
    vigencia: d.vigencia,
    planos: d.planos,
    faltaAceite: d.faltaAceite,
    relogio: d.relogio,
    gateway: d.gateway,
    fornecedor: d.fornecedor,
    temTermos: d.temTermos,
    temSmtp: () => d.mail.disponivel,
  };
  const { contador } = d;
  const limitePublico = limitarTaxa({
    contador,
    janelaMs: QUINZE_MIN_MS,
    maximo: 120,
    chave: criarChaveDoIp(d.logger)('planos'),
  });
  const porUsuario = (prefixo: string, maximo: number) =>
    limitarTaxa({
      contador,
      naFalha: 'FECHAR',
      janelaMs: UMA_HORA_MS,
      maximo,
      chave: (c) => {
        const id = c.get('contexto')?.usuarioId;
        return id === undefined || id === null ? null : `${prefixo}:${id}`;
      },
    });

  return {
    montarRotas(v1, { autenticado, admin }) {
      rotasBilling(v1, {
        relogio: d.relogio,
        autenticado,
        admin,
        limitePublico,
        limiteCupom: porUsuario('cupom', 10),
        planosPublicos: new ConsultarPlanosPublicos(uow, auditor, deps),
        consultarConfiguracao: new ConsultarConfiguracaoDeCobranca(uow, auditor, deps),
        configurar: new ConfigurarCobranca(uow, auditor, deps),
        minhasCobrancas: new ListarMinhasCobrancas(uow, auditor, deps),
        cobrancasAdmin: new ListarCobrancasAdmin(uow, auditor, deps),
        pagamentoManual: new RegistrarPagamentoManual(uow, auditor, deps),
        aplicarCupom: new AplicarCupom(uow, auditor, deps),
        listarCupons: new ListarCupons(uow, auditor, deps),
        criarCupom: new CriarCupom(uow, auditor, deps),
        alterarCupom: new AlterarCupom(uow, auditor, deps),
      });
    },
  };
}

/** Exportação e remoção dos dados do usuário nas tabelas de `billing` (RF-CFG-02/03). */
export function dadosDoUsuario(relogio: Relogio): DadosDoUsuarioDoModulo<Conexao> {
  return new DadosBillingPostgres(relogio);
}
