import type { Result } from '../../../shared-kernel';
import type { Categoria, DadosCategoria } from './categoria';
import type { DadosMeio, MeioPagamento } from './meio-pagamento';
import type { Preferencias } from './parametros';
import type { DadosResponsavel, Responsavel } from './responsavel';
import type { DadosVeiculo, Veiculo } from './veiculo';

/** Repositórios são construídos com `(cx, usuarioId)` e filtram por `usuarioId` (RN-ISO-01). */
export interface RepositorioMeios {
  listar(o: { incluirInativos: boolean }): Promise<MeioPagamento[]>;
  buscar(id: number): Promise<MeioPagamento | null>;
  criar(d: DadosMeio): Promise<Result<number>>;
  atualizar(id: number, d: DadosMeio): Promise<Result<void>>;
  definirAtivo(id: number, ativo: boolean): Promise<void>;
  excluir(id: number): Promise<Result<void>>;
}

export interface RepositorioResponsaveis {
  listar(o: { incluirInativos: boolean }): Promise<Responsavel[]>;
  buscar(id: number): Promise<Responsavel | null>;
  titular(): Promise<Responsavel | null>;
  criar(d: DadosResponsavel): Promise<Result<number>>;
  atualizar(id: number, d: DadosResponsavel): Promise<Result<void>>;
  definirAtivo(id: number, ativo: boolean): Promise<void>;
  excluir(id: number): Promise<Result<void>>;
}

export interface RepositorioCategorias {
  listar(o: { incluirInativos: boolean }): Promise<Categoria[]>;
  buscar(id: number): Promise<Categoria | null>;
  criar(d: DadosCategoria): Promise<Result<number>>;
  atualizar(id: number, d: DadosCategoria): Promise<Result<void>>;
  definirAtivo(id: number, ativo: boolean): Promise<void>;
  excluir(id: number): Promise<Result<void>>;
}

export interface RepositorioVeiculos {
  listar(o: { incluirInativos: boolean }): Promise<Veiculo[]>;
  buscar(id: number): Promise<Veiculo | null>;
  criar(d: DadosVeiculo): Promise<Result<number>>;
  atualizar(id: number, d: DadosVeiculo): Promise<Result<void>>;
  definirAtivo(id: number, ativo: boolean): Promise<void>;
  /** `CADASTRO_EM_USO` quando há abastecimento: a interface oferece inativar (RN-VEI-01). */
  excluir(id: number): Promise<Result<void>>;
}

export interface RepositorioParametros {
  obter(): Promise<Preferencias>;
  salvar(p: Preferencias): Promise<void>;
}

export interface RepositoriosRegistry {
  meios: RepositorioMeios;
  responsaveis: RepositorioResponsaveis;
  categorias: RepositorioCategorias;
  veiculos: RepositorioVeiculos;
  parametros: RepositorioParametros;
}
