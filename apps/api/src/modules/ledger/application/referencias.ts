import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { type ConsultaCadastros, cadastroInativo } from '../../registry/application/consulta-cadastros';
import type { MeioParaCompetencia } from '../domain/lancamento';
import { MEIO_SEM_FECHAMENTO } from '../domain/lancamento-factory';

/**
 * RN-ISO-02: id ausente para o usuário responde 404, como o inexistente.
 * RN-CAD-05: inativo só é recusado onde `exigirAtivos` pede (criação; na edição, o item que mudou).
 */
export async function resolverReferencias(
  c: ConsultaCadastros,
  e: { meioPagamentoId: number | null; responsavelId: number; categoriaId: number | null },
  o: { exigirAtivos: { meio: boolean; responsavel: boolean; categoria: boolean } },
): Promise<Result<{ meio: MeioParaCompetencia }>> {
  const [meio, responsavel, categoria] = await Promise.all([
    e.meioPagamentoId === null ? Promise.resolve(null) : c.meio(e.meioPagamentoId),
    c.responsavel(e.responsavelId),
    e.categoriaId === null ? Promise.resolve(null) : c.categoria(e.categoriaId),
  ]);
  if ((e.meioPagamentoId !== null && !meio) || !responsavel || (e.categoriaId !== null && !categoria))
    return falha(naoEncontrado());
  const inativo =
    (o.exigirAtivos.meio && meio !== null && !meio.ativo) ||
    (o.exigirAtivos.responsavel && !responsavel.ativo) ||
    (o.exigirAtivos.categoria && categoria !== null && !categoria.ativo);
  if (inativo) return falha(cadastroInativo());
  if (e.meioPagamentoId === null) return ok({ meio: MEIO_SEM_FECHAMENTO });
  const paraCompetencia = await c.meioParaCompetencia(e.meioPagamentoId);
  if (!paraCompetencia) return falha(naoEncontrado());
  return ok({ meio: paraCompetencia });
}
