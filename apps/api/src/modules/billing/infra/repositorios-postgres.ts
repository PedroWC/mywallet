import type { Conexao } from '../../../infra/postgres/conexao';
import type { RepositoriosBilling } from '../domain/repositorios';
import { AssinaturaGatewayRepositorioPostgres } from './assinatura-gateway-repositorio-postgres';
import { CobrancaRepositorioPostgres } from './cobranca-repositorio-postgres';
import {
  ConfiguracaoDeCobrancaPostgres,
  CupomRepositorioPostgres,
} from './configuracao-repositorio-postgres';
import { AvisosDeCobrancaPostgres, FilaDoGatewayPostgres } from './fila-do-gateway-postgres';

export function criarRepositoriosBilling(cx: Conexao): RepositoriosBilling {
  return {
    cobrancas: new CobrancaRepositorioPostgres(cx),
    assinaturas: new AssinaturaGatewayRepositorioPostgres(cx),
    configuracao: new ConfiguracaoDeCobrancaPostgres(cx),
    cupons: new CupomRepositorioPostgres(cx),
    fila: new FilaDoGatewayPostgres(cx),
    avisos: new AvisosDeCobrancaPostgres(cx),
  };
}
