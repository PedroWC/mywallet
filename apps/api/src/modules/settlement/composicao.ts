import type { MiddlewareHandler } from 'hono';
import type { DadosDoUsuarioDoModulo } from '../../application/dados-do-usuario';
import type { RotasV1 } from '../../infra/http/app';
import type { Conexao } from '../../infra/oracle/conexao';
import type { Pool } from '../../infra/oracle/pool';
import { UnitOfWorkOracle } from '../../infra/oracle/unit-of-work';
import { sha256Hex } from '../../infra/sha256';
import type { Relogio } from '../../shared-kernel';
import type { ConsultaPorResponsavel } from '../ledger/application/consulta-por-responsavel';
import type { ConsultaCadastros } from '../registry/application/consulta-cadastros';
import { type ConsultaAReceber, ConsultaAReceberPadrao } from './application/consulta-a-receber';
import { ConsultarExtrato } from './application/consultar-extrato';
import type { DepsSettlement } from './application/deps';
import { ExcluirAcerto } from './application/excluir-acerto';
import { ListarAReceber } from './application/listar-a-receber';
import { RegistrarAcerto } from './application/registrar-acerto';
import { rotasSettlement } from './http/rotas';
import { AcertoRepositorioOracle } from './infra/acerto-repositorio-oracle';
import { DadosSettlementOracle } from './infra/dados-do-usuario-oracle';
import { IdempotenciaAcertoOracle } from './infra/idempotencia-acerto-oracle';

export type ModuloSettlement = {
  montarRotas(v1: RotasV1, autenticado: MiddlewareHandler): void;
  /** Porta de aplicação para o `budget` mostrar o total "a receber" (S-04, RN-ARE-02). */
  consultaAReceber: (cx: Conexao, usuarioId: number) => ConsultaAReceber;
};

export function criarModuloSettlement(d: {
  pool: Pool;
  relogio: Relogio;
  consultaCadastros: (cx: Conexao, usuarioId: number) => ConsultaCadastros;
  consultaPorResponsavel: (cx: Conexao, usuarioId: number) => ConsultaPorResponsavel;
}): ModuloSettlement {
  const uow = new UnitOfWorkOracle(d.pool);
  const deps: DepsSettlement<Conexao> = {
    repos: (cx, usuarioId) => ({
      acertos: new AcertoRepositorioOracle(cx, usuarioId),
      idempotencia: new IdempotenciaAcertoOracle(cx, usuarioId),
    }),
    cadastros: d.consultaCadastros,
    porResponsavel: d.consultaPorResponsavel,
    relogio: d.relogio,
    sha256: sha256Hex,
  };
  return {
    consultaAReceber: (cx, usuarioId) =>
      new ConsultaAReceberPadrao(
        d.consultaCadastros(cx, usuarioId),
        d.consultaPorResponsavel(cx, usuarioId),
        new AcertoRepositorioOracle(cx, usuarioId),
      ),
    montarRotas(v1, autenticado) {
      rotasSettlement(v1, {
        autenticado,
        listar: new ListarAReceber(uow, deps),
        extrato: new ConsultarExtrato(uow, deps),
        registrar: new RegistrarAcerto(uow, deps),
        excluir: new ExcluirAcerto(uow, deps),
      });
    },
  };
}

/** Exportação e remoção dos dados do usuário nas tabelas de `settlement` (RF-CFG-02/03). */
export function dadosDoUsuario(): DadosDoUsuarioDoModulo<Conexao> {
  return new DadosSettlementOracle();
}
