import type { Context, MiddlewareHandler } from 'hono';
import { every } from 'hono/combine';
import type { ContadorDeTaxa } from '../../application/contador-de-taxa';
import type { GuardaDeCota } from '../../application/cota';
import type { DadosDoUsuarioDoModulo } from '../../application/dados-do-usuario';
import type { RotasV1 } from '../../infra/http/app';
import { limitarTaxa } from '../../infra/http/limite-de-taxa';
import { umaPorVez } from '../../infra/http/uma-por-vez';
import type { Conexao } from '../../infra/postgres/conexao';
import { GuardaDeCotaPostgres } from '../../infra/postgres/guarda-de-cota-postgres';
import type { Pool } from '../../infra/postgres/pool';
import { UnitOfWorkPostgres } from '../../infra/postgres/unit-of-work';
import { UnitOfWorkComCota } from '../../infra/postgres/unit-of-work-com-cota';
import { sha256Hex } from '../../infra/sha256';
import type { Relogio } from '../../shared-kernel';
import type { FaturaFechadaGateway, VinculoFaturaGateway } from '../ledger/application/fatura-gateways';
import type { LancamentoGateway } from '../ledger/application/lancamento-gateway';
import type { ConsultaCadastros } from '../registry/application/consulta-cadastros';
import { ConsultarConferencia } from './application/consultar-conferencia';
import type { DepsStatement } from './application/deps';
import { ExcluirFatura } from './application/excluir-fatura';
import { FecharFatura } from './application/fechar-fatura';
import { ImportarFatura } from './application/importar-fatura';
import { ListarCandidatos } from './application/listar-candidatos';
import { ListarFaturas } from './application/listar-faturas';
import { ReabrirFatura } from './application/reabrir-fatura';
import { ReprocessarFatura } from './application/reprocessar-fatura';
import { ResolverItem } from './application/resolver-item';
import { type ExtratorTextoPdf, ParserGenerico, ParserRegistry } from './domain';
import { rotasStatement } from './http/rotas';
import { DadosStatementPostgres } from './infra/dados-do-usuario-postgres';
import { ExtratorComFila } from './infra/extrator-com-fila';
import { ExtratorIsolado } from './infra/extrator-isolado';
import { FaturaRepositorioPostgres } from './infra/fatura-repositorio-postgres';
import { FaturaFechadaPostgres, VinculoFaturaPostgres } from './infra/gateways-fatura-postgres';

export const LIMITE_IMPORTACOES_POR_MINUTO = 6;

export type ModuloStatement = { montarRotas(v1: RotasV1, autenticado: MiddlewareHandler): void };

type DepsExternas = {
  relogio: Relogio;
  consultaCadastros: (cx: Conexao, usuarioId: number) => ConsultaCadastros;
  lancamentoGateway: (cx: Conexao, usuarioId: number) => LancamentoGateway;
  /** Substituível em teste. */
  extrator?: ExtratorTextoPdf;
  guarda?: GuardaDeCota<Conexao>;
};

/**
 * Implementações das portas do `ledger` que leem `fatura`/`fatura_item` (RN-LAN-08/09). Não dependem
 * do módulo `ledger`: a raiz as cria antes dele e as injeta.
 */
export function criarGatewaysFatura(): {
  faturaFechada: (cx: Conexao, usuarioId: number) => FaturaFechadaGateway;
  vinculoFatura: (cx: Conexao, usuarioId: number) => VinculoFaturaGateway;
} {
  return {
    faturaFechada: (cx, usuarioId) => new FaturaFechadaPostgres(cx, usuarioId),
    vinculoFatura: (cx, usuarioId) => new VinculoFaturaPostgres(cx, usuarioId),
  };
}

export function criarDepsStatement(d: DepsExternas): DepsStatement<Conexao> {
  return {
    guarda: d.guarda ?? new GuardaDeCotaPostgres(d.relogio),
    // RNF-08: no máximo 2 extrações simultâneas no processo; a próxima espera até 10 s (senão 429).
    extrator: d.extrator ?? new ExtratorComFila(new ExtratorIsolado()),
    // Q-01: sem parsers específicos ainda; o genérico é o fallback de todos os emissores.
    parsers: new ParserRegistry([], new ParserGenerico()),
    faturas: (cx, usuarioId) => new FaturaRepositorioPostgres(cx, usuarioId, () => d.relogio.agora()),
    lancamentos: d.lancamentoGateway,
    cadastros: d.consultaCadastros,
    relogio: d.relogio,
    sha256: sha256Hex,
  };
}

export function criarModuloStatement(
  d: DepsExternas & { pool: Pool; contador: ContadorDeTaxa },
): ModuloStatement {
  const deps = criarDepsStatement(d);
  const uow = new UnitOfWorkComCota(new UnitOfWorkPostgres(d.pool), deps.guarda);
  // RNF-08: 6 importações por minuto por usuário (o PDF custa CPU), além dos 100/min gerais.
  const chaveDoUsuario = (c: Context) => {
    const id = c.get('contexto')?.usuarioId;
    return id === undefined ? null : `importar-fatura:${id}`;
  };
  const porMinuto = limitarTaxa({
    contador: d.contador,
    janelaMs: 60_000,
    maximo: LIMITE_IMPORTACOES_POR_MINUTO,
    chave: chaveDoUsuario,
  });
  const limiteImportacao = every(porMinuto, umaPorVez(chaveDoUsuario));
  return {
    montarRotas(v1, autenticado) {
      rotasStatement(v1, {
        autenticado,
        limiteImportacao,
        importar: new ImportarFatura(uow, deps),
        listar: new ListarFaturas(uow, deps),
        consultar: new ConsultarConferencia(uow, deps),
        candidatos: new ListarCandidatos(uow, deps),
        resolver: new ResolverItem(uow, deps),
        reprocessar: new ReprocessarFatura(uow, deps),
        fechar: new FecharFatura(uow, deps),
        reabrir: new ReabrirFatura(uow, deps),
        excluir: new ExcluirFatura(uow, deps),
      });
    },
  };
}

/** Exportação e remoção dos dados do usuário nas tabelas de `statement` (RF-CFG-02/03). */
export function dadosDoUsuario(): DadosDoUsuarioDoModulo<Conexao> {
  return new DadosStatementPostgres();
}

/** O que os lembretes de vencimento leem deste módulo (RN-LEM-02, RN-LEM-03). */
export { leituraParaLembretes } from './infra/lembretes-gateway-postgres';
