import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { type ConsultaCadastros, cadastroInativo } from '../../registry/application/consulta-cadastros';
import type { ParteDivisao } from '../domain/divisao';

/**
 * RN-ISO-02, RN-DIV-01: cada responsável da divisão é do usuário (senão 404, igual ao inexistente) e está
 * ativo. `jaNaDivisao` são os que a divisão gravada já tinha: uma edição não os revalida (RN-CAD-05).
 */
export async function conferirResponsaveisDaDivisao(
  cadastros: ConsultaCadastros,
  partes: readonly ParteDivisao[],
  jaNaDivisao: ReadonlySet<number> = new Set(),
): Promise<Result<void>> {
  for (const p of partes) {
    const r = await cadastros.responsavel(p.responsavelId);
    if (!r) return falha(naoEncontrado());
    if (!r.ativo && !jaNaDivisao.has(p.responsavelId)) return falha(cadastroInativo());
  }
  return ok(undefined);
}
