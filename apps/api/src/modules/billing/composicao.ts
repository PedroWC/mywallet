import type { MiddlewareHandler } from 'hono';
import type { Logger } from 'pino';
import type { BaseUseCase } from '../../application/base-use-case';
import type { CatalogoDePlanos } from '../../application/catalogo-de-planos';
import type { CobrancaDaConta } from '../../application/cobranca-da-conta';
import type { ContadorDeTaxa } from '../../application/contador-de-taxa';
import type { ContextoExecucao } from '../../application/contexto';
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
import { falha, ok, type Relogio } from '../../shared-kernel';
import { AvisadorDeCobranca } from './application/avisar-cobranca';
import {
  ConfigurarCobranca,
  ConsultarConfiguracaoDeCobranca,
  ConsultarPlanosPublicos,
} from './application/configurar-cobranca';
import { ContratarPlano } from './application/contratar';
import type { DepsBilling } from './application/deps';
import { CancelarRenovacao, DesistirDaAssinatura } from './application/encerrar';
import { encerrarAssinaturaNoGateway } from './application/encerrar-assinatura';
import { ListarCobrancasAdmin, ListarMinhasCobrancas } from './application/listar-cobrancas';
import { RegistrarPagamentoManual } from './application/registrar-pagamento-manual';
import { SincronizadorDoGateway } from './application/sincronizar-gateway';
import {
  AlterarCupom,
  AplicarCupom,
  CriarCupom,
  iniciarTeste,
  ListarCupons,
} from './application/teste-e-cupom';
import type { Fornecedor } from './domain/condicoes-de-venda';
import { gatewayIndisponivel } from './domain/erros';
import { FalhaNoGateway, type GatewayDePagamento } from './domain/gateway';
import { rotasBilling } from './http/rotas';
import { rotasAssinatura } from './http/rotas-assinatura';
import { agendar, umDeCadaVez } from './infra/agendador';
import { DadosBillingPostgres } from './infra/dados-billing-postgres';
import { GatewayMercadoPago } from './infra/mercado-pago';
import { criarRepositoriosBilling } from './infra/repositorios-postgres';

/** Portas do `identity`, dono de `assinatura` e do catálogo de planos. */
export type PortasDoIdentity = {
  vigencia: (cx: Conexao) => VigenciaDaAssinatura;
  planos: (cx: Conexao) => CatalogoDePlanos;
};

/** Gateway e quem vende; `null` = não configurado, e a venda não liga (D-13). */
export type ConfiguracaoDoAmbiente = {
  gateway: GatewayDePagamento | null;
  segredoDoWebhook: string | null;
  fornecedor: Fornecedor | null;
};

export type DepsModuloBilling = PortasDoIdentity &
  ConfiguracaoDoAmbiente & {
    pool: Pool;
    relogio: Relogio;
    logger: Logger;
    contador: ContadorDeTaxa;
    mail: MailSender;
    faltaAceite: (cx: Conexao, usuarioId: number) => Promise<boolean>;
    temTermos: boolean;
    appUrl: string;
  };

export type ModuloBilling = {
  montarRotas(v1: RotasV1, guardas: { autenticado: MiddlewareHandler; admin: MiddlewareHandler }): void;
  /** Aplica os avisos recebidos e faz os pedidos pendentes ao gateway. */
  processarFila(): Promise<void>;
  /** Conferência diária no gateway (CA-W07). */
  conferirTudo(): Promise<void>;
  /** Fim da carência no cartão e avisos por e-mail (C4). */
  avisar(): Promise<void>;
  /** Liga as rotinas acima, cada uma no seu ritmo. Só o processo da API chama. */
  agendar(): { parar(): void };
};

const UM_MINUTO_MS = 60_000;
const QUINZE_MIN_MS = 15 * UM_MINUTO_MS;
const UMA_HORA_MS = 60 * UM_MINUTO_MS;

export function configuracaoDoAmbiente(a: Ambiente, logger: Logger): ConfiguracaoDoAmbiente {
  const emTeste = a.NODE_ENV === 'test';
  if (a.MP_URL_TESTE !== undefined && !emTeste) logger.warn('MP_URL_TESTE ignorada fora de NODE_ENV=test');
  const { FORNECEDOR_NOME: nome, FORNECEDOR_DOCUMENTO: documento, FORNECEDOR_ENDERECO: endereco } = a;
  const contato = a.TERMOS_CONTATO;
  return {
    gateway: a.MP_ACCESS_TOKEN
      ? new GatewayMercadoPago({
          token: a.MP_ACCESS_TOKEN,
          appUrl: a.APP_URL,
          ...(emTeste && a.MP_URL_TESTE ? { url: a.MP_URL_TESTE } : {}),
        })
      : null,
    segredoDoWebhook: a.MP_WEBHOOK_SECRET ?? null,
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
    encerrarRenovacao: (cx, usuarioId, agora) =>
      encerrarAssinaturaNoGateway(criarRepositoriosBilling(cx), usuarioId, agora),
  };
}

const nomeDoErro = (erro: unknown) => (erro instanceof Error ? erro.name : 'desconhecido');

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
  const chaveDoIp = criarChaveDoIp(d.logger);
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

  const aviso = (mensagem: string, extra: Record<string, unknown>) => d.logger.warn(extra, mensagem);
  const sincronizador = d.gateway && new SincronizadorDoGateway(uow, deps, d.gateway, aviso);
  const avisador = new AvisadorDeCobranca(uow, deps, d.mail, d.appUrl, aviso);
  const processarFila = umDeCadaVez(async () => {
    await sincronizador?.processarFila();
    // A confirmação do pagamento não espera a rotina de cada hora.
    await avisador.enviarPendentes();
  });
  const conferirTudo = umDeCadaVez(async () => sincronizador?.conferirTudo());
  const avisar = umDeCadaVez(() => avisador.rodar());
  /** Depois de responder, sem esperar: o que falhar aqui a rotina de cada minuto refaz. */
  const acordar = () =>
    void processarFila().catch((erro: unknown) =>
      aviso('falha ao processar a fila do gateway', { erro: nomeDoErro(erro) }),
    );
  const eAcorda = <E, S>(caso: BaseUseCase<E, S, Conexao>) => ({
    async rodar(entrada: E, ctx: ContextoExecucao) {
      const r = await caso.rodar(entrada, ctx);
      if (r.ok) acordar();
      return r;
    },
  });

  return {
    processarFila,
    conferirTudo,
    avisar,
    agendar: () =>
      agendar(
        [
          { nome: 'fila', aCadaMs: UM_MINUTO_MS, atrasoMs: UM_MINUTO_MS, rodar: processarFila },
          { nome: 'avisos', aCadaMs: UMA_HORA_MS, atrasoMs: 2 * UM_MINUTO_MS, rodar: avisar },
          { nome: 'conferencia', aCadaMs: 24 * UMA_HORA_MS, atrasoMs: 5 * UM_MINUTO_MS, rodar: conferirTudo },
        ],
        aviso,
      ),
    montarRotas(v1, { autenticado, admin }) {
      rotasAssinatura(v1, {
        autenticado,
        limiteContratar: porUsuario('contratar', 10),
        limiteConferir: porUsuario('conferir', 60),
        limiteWebhook: limitarTaxa({
          contador,
          janelaMs: UM_MINUTO_MS,
          maximo: 300,
          chave: chaveDoIp('webhook-mp'),
        }),
        contratar: new ContratarPlano(uow, auditor, deps, aviso),
        conferir: {
          async rodar(_entrada, ctx) {
            if (!sincronizador) return ok({ aguardando: false });
            try {
              return ok(await sincronizador.conferirConta(ctx.usuarioId as number));
            } catch (erro) {
              if (erro instanceof FalhaNoGateway) return falha(gatewayIndisponivel());
              throw erro;
            }
          },
        },
        cancelar: eAcorda(new CancelarRenovacao(uow, auditor, deps)),
        desistir: eAcorda(new DesistirDaAssinatura(uow, auditor, deps)),
        segredoDoWebhook: d.gateway ? d.segredoDoWebhook : null,
        async receberAviso(e) {
          await uow.executar(async (cx) =>
            ok(await criarRepositoriosBilling(cx).fila.receber(e, d.relogio.agora())),
          );
          acordar();
        },
      });
      rotasBilling(v1, {
        relogio: d.relogio,
        autenticado,
        admin,
        limitePublico: limitarTaxa({
          contador,
          janelaMs: QUINZE_MIN_MS,
          maximo: 120,
          chave: chaveDoIp('planos'),
        }),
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
