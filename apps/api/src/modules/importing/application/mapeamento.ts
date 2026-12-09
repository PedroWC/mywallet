import type { MapeamentoPlanilha } from '@extrato/shared';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { type ConsultaCadastros, cadastroInativo } from '../../registry/application/consulta-cadastros';
import type { LinhaInterpretada } from '../domain';

export type LinhaMapeada = LinhaInterpretada & { meioPagamentoId: number; responsavelId: number };

/**
 * RN-IMP-02: proprietário com `ignorar` → ignorada; sem mapa, sem meio ou sem responsável → pendência.
 */
export function aplicarMapeamento(
  linhas: LinhaInterpretada[],
  m: MapeamentoPlanilha,
): { aImportar: LinhaMapeada[]; ignoradasPorMapa: number; pendencias: LinhaInterpretada[] } {
  const porValor = new Map(m.proprietarios.map((p) => [p.valor.trim(), p]));
  const aImportar: LinhaMapeada[] = [];
  const pendencias: LinhaInterpretada[] = [];
  let ignoradasPorMapa = 0;
  for (const linha of linhas) {
    const item = porValor.get(linha.proprietario);
    if (item?.ignorar) {
      ignoradasPorMapa++;
    } else if (item && item.meioPagamentoId !== null && item.responsavelId !== null) {
      aImportar.push({ ...linha, meioPagamentoId: item.meioPagamentoId, responsavelId: item.responsavelId });
    } else {
      pendencias.push(linha);
    }
  }
  return { aImportar, ignoradasPorMapa, pendencias };
}

/**
 * RN-ISO-02: meio/responsável alheio ou inexistente → 404 igual; inativo → 422 `CADASTRO_INATIVO`.
 * Itens com `ignorar` não referenciam nada e não são conferidos.
 */
export async function validarMapeamento(c: ConsultaCadastros, m: MapeamentoPlanilha): Promise<Result<void>> {
  let inativo = false;
  for (const item of m.proprietarios) {
    if (item.ignorar) continue;
    if (item.meioPagamentoId !== null) {
      const meio = await c.meio(item.meioPagamentoId);
      if (!meio) return falha(naoEncontrado());
      if (!meio.ativo) inativo = true;
    }
    if (item.responsavelId !== null) {
      const resp = await c.responsavel(item.responsavelId);
      if (!resp) return falha(naoEncontrado());
      if (!resp.ativo) inativo = true;
    }
  }
  return inativo ? falha(cadastroInativo()) : ok(undefined);
}
