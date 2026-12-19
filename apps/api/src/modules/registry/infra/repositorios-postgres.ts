import type { Conexao } from '../../../infra/postgres/conexao';
import type { RepositoriosRegistry } from '../domain/repositorios';
import { CategoriaRepositorioPostgres } from './categoria-repositorio-postgres';
import { MeioRepositorioPostgres } from './meio-repositorio-postgres';
import { ParametrosRepositorioPostgres } from './parametros-repositorio-postgres';
import { ResponsavelRepositorioPostgres } from './responsavel-repositorio-postgres';
import { VeiculoRepositorioPostgres } from './veiculo-repositorio-postgres';

export function criarRepositoriosRegistry(cx: Conexao, usuarioId: number): RepositoriosRegistry {
  return {
    meios: new MeioRepositorioPostgres(cx, usuarioId),
    responsaveis: new ResponsavelRepositorioPostgres(cx, usuarioId),
    categorias: new CategoriaRepositorioPostgres(cx, usuarioId),
    veiculos: new VeiculoRepositorioPostgres(cx, usuarioId),
    parametros: new ParametrosRepositorioPostgres(cx, usuarioId),
  };
}
