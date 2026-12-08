import type { MiddlewareHandler } from 'hono';
import type { RotasV1 } from '../../infra/http/app';
import type { Conexao } from '../../infra/oracle/conexao';
import type { Pool } from '../../infra/oracle/pool';
import { UnitOfWorkOracle } from '../../infra/oracle/unit-of-work';
import type { Relogio } from '../../shared-kernel';
import type { ConsultaCadastros } from '../registry/application/consulta-cadastros';
import { AlterarSituacaoRecorrencia } from './application/alterar-situacao-recorrencia';
import { AtualizarLancamento } from './application/atualizar-lancamento';
import { AtualizarRecorrencia } from './application/atualizar-recorrencia';
import { ConsultarLancamento } from './application/consultar-lancamento';
import { ConsultarPadroes } from './application/consultar-padroes';
import { CriarLancamento } from './application/criar-lancamento';
import { CriarRecorrencia } from './application/criar-recorrencia';
import type { DepsLedger } from './application/deps';
import { EncerrarRecorrencia } from './application/encerrar-recorrencia';
import { ExcluirLancamento } from './application/excluir-lancamento';
import { ExcluirRecorrencia } from './application/excluir-recorrencia';
import { GerarFixos } from './application/gerar-fixos';
import { ListarLancamentos } from './application/listar-lancamentos';
import { ListarRecorrencias } from './application/listar-recorrencias';
import { PreviaGeracaoFixos } from './application/previa-geracao-fixos';
import { SugerirEstabelecimentos } from './application/sugerir-estabelecimentos';
import { type FaturaFechadaGateway, FaturaFechadaSempreAberta } from './domain/portas';
import { rotasLedger } from './http/rotas';
import { rotasRecorrencias } from './http/rotas-recorrencias';
import { criarRepositoriosLedger } from './infra/repositorios-oracle';
import { sha256Hex } from './infra/sha256';

export type ModuloLedger = { montarRotas(v1: RotasV1, autenticado: MiddlewareHandler): void };

const sempreAberta = new FaturaFechadaSempreAberta();

export function criarModuloLedger(d: {
  pool: Pool;
  relogio: Relogio;
  consultaCadastros: (cx: Conexao, usuarioId: number) => ConsultaCadastros;
  faturaFechada?: (cx: Conexao, usuarioId: number) => FaturaFechadaGateway;
}): ModuloLedger {
  const uow = new UnitOfWorkOracle(d.pool);
  const deps: DepsLedger<Conexao> = {
    repos: criarRepositoriosLedger,
    cadastros: d.consultaCadastros,
    faturaFechada: d.faturaFechada ?? (() => sempreAberta),
    relogio: d.relogio,
    sha256: sha256Hex,
  };
  return {
    montarRotas(v1, autenticado) {
      rotasLedger(v1, {
        autenticado,
        criar: new CriarLancamento(uow, deps),
        atualizar: new AtualizarLancamento(uow, deps),
        excluir: new ExcluirLancamento(uow, deps),
        consultar: new ConsultarLancamento(uow, deps),
        listar: new ListarLancamentos(uow, deps),
        sugerir: new SugerirEstabelecimentos(uow, deps),
        padroes: new ConsultarPadroes(uow, deps),
      });
      rotasRecorrencias(v1, {
        autenticado,
        listar: new ListarRecorrencias(uow, deps),
        criar: new CriarRecorrencia(uow, deps),
        atualizar: new AtualizarRecorrencia(uow, deps),
        situacao: new AlterarSituacaoRecorrencia(uow, deps),
        encerrar: new EncerrarRecorrencia(uow, deps),
        excluir: new ExcluirRecorrencia(uow, deps),
        previa: new PreviaGeracaoFixos(uow, deps),
        gerar: new GerarFixos(uow, deps),
      });
    },
  };
}
