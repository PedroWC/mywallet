import type { RemovedorDeDados } from '../../../application/dados-do-usuario';
import type { RepositoriosIdentity } from '../domain/repositorios';
import type { Usuario } from '../domain/usuario';

/**
 * Remoção definitiva da conta (RF-CFG-03), dentro da transação do chamador: qualquer erro desfaz
 * tudo (RNF-20). Primeiro os módulos financeiros, na ordem dada (filhos antes dos pais; as FKs
 * entre tabelas financeiras não têm CASCADE), depois sessões, links de redefinição, convites do
 * usuário (o aceito por ele e os destinados ao e-mail dele), lista de espera e pedidos de cadastro do
 * e-mail (T2-O6) e, por fim, o `usuario` (os aceites de termos caem em cascata). Os convites
 * criados por ele ficam com `criado_por` NULL (FK ON DELETE SET NULL). Na auditoria ficam só ids:
 * o e-mail dele (sem caixa) some do `detalhe` dos eventos de convite e o `ip` dos eventos dele (ator ele,
 * ou sem ator e alvo ele) é anulado; o ip do admin em eventos que só o têm como alvo fica.
 */
export async function removerConta<Cx>(
  cx: Cx,
  alvo: Pick<Usuario, 'id' | 'email'>,
  d: { repos: RepositoriosIdentity; dadosDoUsuario: readonly RemovedorDeDados<Cx>[] },
): Promise<void> {
  for (const modulo of d.dadosDoUsuario) await modulo.remover(cx, alvo.id);
  await d.repos.refreshTokens.excluirDoUsuario(alvo.id);
  await d.repos.resetSenha.excluirDoUsuario(alvo.id);
  await d.repos.convites.excluirDoUsuario(alvo.id, alvo.email);
  await d.repos.cadastro.excluirDoEmail(alvo.email);
  await d.repos.expurgoAuditoria.anonimizarUsuario(alvo.id, alvo.email);
  await d.repos.usuarios.excluir(alvo.id);
}
