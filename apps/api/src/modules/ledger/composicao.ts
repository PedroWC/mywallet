import type { MiddlewareHandler } from 'hono';
import type { RotasV1 } from '../../infra/http/app';
import type { Conexao } from '../../infra/oracle/conexao';
import type { Pool } from '../../infra/oracle/pool';
import { UnitOfWorkOracle } from '../../infra/oracle/unit-of-work';
import type { Relogio } from '../../shared-kernel';
import type { ConsultaCadastros } from '../registry/application/consulta-cadastros';
import { AtualizarLancamento } from './application/atualizar-lancamento';
import { ConsultarLancamento } from './application/consultar-lancamento';
import { ConsultarPadroes } from './application/consultar-padroes';
import { CriarLancamento } from './application/criar-lancamento';
import type { DepsLedger } from './application/deps';
import { ExcluirLancamento } from './application/excluir-lancamento';
import { ListarLancamentos } from './application/listar-lancamentos';
import { SugerirEstabelecimentos } from './application/sugerir-estabelecimentos';
import { type FaturaFechadaGateway, FaturaFechadaSempreAberta } from './domain/portas';
import { rotasLedger } from './http/rotas';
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
    },
  };
}
