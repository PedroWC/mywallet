import type { Centavos } from '../../../shared-kernel';
import { Competencia, dataNoFuso, ok, type Result } from '../../../shared-kernel';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import { validarCompetenciaDeGeracao } from '../domain/geracao-fixos';
import type { MeioParaCompetencia } from '../domain/lancamento';
import type { Recorrencia } from '../domain/recorrencia';
import type { RepositoriosLedger } from '../domain/repositorios';

export type ContextoGeracao = {
  competencia: Competencia;
  aplicaveis: Recorrencia[];
  geradas: Set<number>;
  valoresAnteriores: Map<number, Centavos>;
  meios: Map<number, MeioParaCompetencia>;
};

/**
 * Carrega o necessário para planejar a geração (UC-07). Os meios vêm todos, inclusive inativos:
 * cadastro inativo não bloqueia a geração, e `planejarGeracao` descartaria em silêncio o fixo sem meio.
 */
export async function carregarContextoGeracao(
  repos: RepositoriosLedger,
  cadastros: ConsultaCadastros,
  alvo: string,
  agora: Date,
): Promise<Result<ContextoGeracao>> {
  const c = Competencia.parse(alvo);
  if (!c.ok) return c;
  const atual = Competencia.daData(dataNoFuso(agora, await cadastros.fuso()));
  const valida = validarCompetenciaDeGeracao(c.valor, atual);
  if (!valida.ok) return valida;

  const aplicaveis = await repos.recorrencias.aplicaveis(c.valor);
  const [geradas, valoresAnteriores] = await Promise.all([
    repos.recorrencias.geradas(c.valor),
    repos.recorrencias.valoresAnteriores(c.valor),
  ]);
  const meios = new Map<number, MeioParaCompetencia>();
  for (const id of new Set(aplicaveis.map((r) => r.meioPagamentoId).filter((m): m is number => m !== null))) {
    const m = await cadastros.meioParaCompetencia(id);
    if (m) meios.set(id, m);
  }
  return ok({ competencia: c.valor, aplicaveis, geradas, valoresAnteriores, meios });
}
