import type { Conexao } from '../../../infra/oracle/conexao';
import type { RepositoriosIdentity } from '../domain/repositorios';
import { AuditoriaConsultaOracle } from './auditoria-consulta-oracle';
import { ConviteRepositorioOracle } from './convite-repositorio-oracle';
import { RefreshTokenRepositorioOracle } from './refresh-token-repositorio-oracle';
import { ResetSenhaRepositorioOracle } from './reset-senha-repositorio-oracle';
import { UsuarioRepositorioOracle } from './usuario-repositorio-oracle';

export function criarRepositoriosOracle(cx: Conexao): RepositoriosIdentity {
  return {
    transacao: {
      tornarSerializavel: async () => void (await cx.execute('SET TRANSACTION ISOLATION LEVEL SERIALIZABLE')),
    },
    usuarios: new UsuarioRepositorioOracle(cx),
    convites: new ConviteRepositorioOracle(cx),
    refreshTokens: new RefreshTokenRepositorioOracle(cx),
    resetSenha: new ResetSenhaRepositorioOracle(cx),
    auditoria: new AuditoriaConsultaOracle(cx),
  };
}
