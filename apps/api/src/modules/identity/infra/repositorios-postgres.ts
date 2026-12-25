import type { Conexao } from '../../../infra/postgres/conexao';
import type { RepositoriosIdentity } from '../domain/repositorios';
import { AuditoriaConsultaPostgres } from './auditoria-consulta-postgres';
import { AuditoriaExpurgoPostgres } from './auditoria-expurgo-postgres';
import { AceitesRepositorioPostgres, CadastroRepositorioPostgres } from './cadastro-repositorio-postgres';
import { ConviteRepositorioPostgres } from './convite-repositorio-postgres';
import { MetricasConsultaPostgres } from './metricas-consulta-postgres';
import { PainelConsultaPostgres } from './painel-consulta-postgres';
import { PlanoRepositorioPostgres } from './plano-repositorio-postgres';
import { RefreshTokenRepositorioPostgres } from './refresh-token-repositorio-postgres';
import { ResetSenhaRepositorioPostgres } from './reset-senha-repositorio-postgres';
import { TokenApiRepositorioPostgres } from './token-api-repositorio-postgres';
import { UsuarioRepositorioPostgres } from './usuario-repositorio-postgres';

export function criarRepositoriosPostgres(cx: Conexao): RepositoriosIdentity {
  return {
    transacao: {
      tornarSomenteLeitura: async () =>
        void (await cx.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY')),
    },
    usuarios: new UsuarioRepositorioPostgres(cx),
    convites: new ConviteRepositorioPostgres(cx),
    refreshTokens: new RefreshTokenRepositorioPostgres(cx),
    resetSenha: new ResetSenhaRepositorioPostgres(cx),
    tokensApi: new TokenApiRepositorioPostgres(cx),
    planos: new PlanoRepositorioPostgres(cx),
    cadastro: new CadastroRepositorioPostgres(cx),
    aceites: new AceitesRepositorioPostgres(cx),
    auditoria: new AuditoriaConsultaPostgres(cx),
    painel: new PainelConsultaPostgres(cx),
    metricas: new MetricasConsultaPostgres(cx),
    expurgoAuditoria: new AuditoriaExpurgoPostgres(cx),
  };
}
