import type { MiddlewareHandler } from 'hono';
import type { GuardaDeCota } from '../../application/cota';
import type { DadosDoUsuarioDoModulo } from '../../application/dados-do-usuario';
import type { OnboardingFinanceiro } from '../../application/onboarding';
import type { RotasV1 } from '../../infra/http/app';
import type { Conexao } from '../../infra/postgres/conexao';
import { GuardaDeCotaPostgres } from '../../infra/postgres/guarda-de-cota-postgres';
import type { Pool } from '../../infra/postgres/pool';
import { UnitOfWorkPostgres } from '../../infra/postgres/unit-of-work';
import { UnitOfWorkComCota } from '../../infra/postgres/unit-of-work-com-cota';
import { type Relogio, relogioDoSistema } from '../../shared-kernel';
import { AlterarAtivoCategoria } from './application/alterar-ativo-categoria';
import { AlterarAtivoMeio } from './application/alterar-ativo-meio';
import { AlterarAtivoResponsavel } from './application/alterar-ativo-responsavel';
import { AlterarAtivoVeiculo } from './application/alterar-ativo-veiculo';
import { AtualizarCategoria } from './application/atualizar-categoria';
import { AtualizarMeio } from './application/atualizar-meio';
import { AtualizarPreferencias } from './application/atualizar-preferencias';
import { AtualizarResponsavel } from './application/atualizar-responsavel';
import { AtualizarVeiculo } from './application/atualizar-veiculo';
import { type ConsultaCadastros, criarConsultaCadastros } from './application/consulta-cadastros';
import { ConsultarPreferencias } from './application/consultar-preferencias';
import { CriarCategoria } from './application/criar-categoria';
import { CriarMeio } from './application/criar-meio';
import { CriarResponsavel } from './application/criar-responsavel';
import { CriarVeiculo } from './application/criar-veiculo';
import type { DepsRegistry } from './application/deps';
import { ExcluirCategoria } from './application/excluir-categoria';
import { ExcluirMeio } from './application/excluir-meio';
import { ExcluirResponsavel } from './application/excluir-responsavel';
import { ExcluirVeiculo } from './application/excluir-veiculo';
import { ListarCategorias } from './application/listar-categorias';
import { ListarMeios } from './application/listar-meios';
import { ListarResponsaveis } from './application/listar-responsaveis';
import { ListarVeiculos } from './application/listar-veiculos';
import { rotasRegistry } from './http/rotas';
import { DadosRegistryPostgres } from './infra/dados-do-usuario-postgres';
import { OnboardingPostgres } from './infra/onboarding-postgres';
import { criarRepositoriosRegistry } from './infra/repositorios-postgres';

export type ModuloRegistry = {
  montarRotas(v1: RotasV1, autenticado: MiddlewareHandler): void;
  onboarding: OnboardingFinanceiro<Conexao>;
  consultaCadastros: (cx: Conexao, usuarioId: number) => ConsultaCadastros;
};

export function criarModuloRegistry(d: {
  pool: Pool;
  relogio?: Relogio;
  guarda?: GuardaDeCota<Conexao>;
  temSmtp?: () => boolean;
}): ModuloRegistry {
  const guarda = d.guarda ?? new GuardaDeCotaPostgres(d.relogio ?? relogioDoSistema());
  const uow = new UnitOfWorkComCota(new UnitOfWorkPostgres(d.pool), guarda);
  const deps: DepsRegistry<Conexao> = { repos: criarRepositoriosRegistry, guarda };
  return {
    onboarding: new OnboardingPostgres(),
    consultaCadastros: (cx, usuarioId) => criarConsultaCadastros(criarRepositoriosRegistry(cx, usuarioId)),
    montarRotas(v1, autenticado) {
      rotasRegistry(v1, {
        autenticado,
        meios: {
          listar: new ListarMeios(uow, deps),
          criar: new CriarMeio(uow, deps),
          atualizar: new AtualizarMeio(uow, deps),
          alterarAtivo: new AlterarAtivoMeio(uow, deps),
          excluir: new ExcluirMeio(uow, deps),
        },
        responsaveis: {
          listar: new ListarResponsaveis(uow, deps),
          criar: new CriarResponsavel(uow, deps),
          atualizar: new AtualizarResponsavel(uow, deps),
          alterarAtivo: new AlterarAtivoResponsavel(uow, deps),
          excluir: new ExcluirResponsavel(uow, deps),
        },
        categorias: {
          listar: new ListarCategorias(uow, deps),
          criar: new CriarCategoria(uow, deps),
          atualizar: new AtualizarCategoria(uow, deps),
          alterarAtivo: new AlterarAtivoCategoria(uow, deps),
          excluir: new ExcluirCategoria(uow, deps),
        },
        veiculos: {
          listar: new ListarVeiculos(uow, deps),
          criar: new CriarVeiculo(uow, deps),
          atualizar: new AtualizarVeiculo(uow, deps),
          alterarAtivo: new AlterarAtivoVeiculo(uow, deps),
          excluir: new ExcluirVeiculo(uow, deps),
        },
        consultarPreferencias: new ConsultarPreferencias(uow, deps),
        atualizarPreferencias: new AtualizarPreferencias(uow, deps),
        temSmtp: d.temSmtp ?? (() => false),
      });
    },
  };
}

/** Exportação e remoção dos dados do usuário nas tabelas de `registry` (RF-CFG-02/03). */
export function dadosDoUsuario(): DadosDoUsuarioDoModulo<Conexao> {
  return new DadosRegistryPostgres();
}

/** O que os lembretes de vencimento leem deste módulo (RN-LEM-02, RN-LEM-03). */
export { leituraParaLembretes } from './infra/lembretes-gateway-postgres';
