import type { Conexao } from '../../../infra/oracle/conexao';
import type { RepositoriosRegistry } from '../domain/repositorios';
import { CategoriaRepositorioOracle } from './categoria-repositorio-oracle';
import { MeioRepositorioOracle } from './meio-repositorio-oracle';
import { ParametrosRepositorioOracle } from './parametros-repositorio-oracle';
import { ResponsavelRepositorioOracle } from './responsavel-repositorio-oracle';

export function criarRepositoriosRegistry(cx: Conexao, usuarioId: number): RepositoriosRegistry {
  return {
    meios: new MeioRepositorioOracle(cx, usuarioId),
    responsaveis: new ResponsavelRepositorioOracle(cx, usuarioId),
    categorias: new CategoriaRepositorioOracle(cx, usuarioId),
    parametros: new ParametrosRepositorioOracle(cx, usuarioId),
  };
}
