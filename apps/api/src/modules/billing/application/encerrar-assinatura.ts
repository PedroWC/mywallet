import type { RepositoriosBilling } from '../domain/repositorios';

/**
 * Encerra aqui a assinatura viva da conta e enfileira o cancelamento no gateway. Vale na hora para o Extrato;
 * a fila tenta de novo até o gateway aceitar (CA-H04). Exige a conta travada. `false` = não havia assinatura.
 */
export async function encerrarAssinaturaNoGateway(
  repos: Pick<RepositoriosBilling, 'assinaturas' | 'fila'>,
  usuarioId: number,
  agora: Date,
): Promise<boolean> {
  const viva = await repos.assinaturas.viva(usuarioId);
  if (!viva) return false;
  await repos.assinaturas.mudar(viva.id, { status: 'CANCELADA', canceladaEm: agora, link: null });
  if (viva.preapprovalId) await repos.fila.enfileirar('CANCELAR_ASSINATURA', viva.preapprovalId, agora);
  return true;
}
