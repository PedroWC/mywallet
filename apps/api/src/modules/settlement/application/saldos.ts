import { type Centavos, somar } from '../../../shared-kernel';
import type { ConsultaPorResponsavel } from '../../ledger/application/consulta-por-responsavel';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import type { RepositorioAcertos } from '../domain';
import { type SituacaoSaldo, saldoAReceber, situacaoDoSaldo } from '../domain';

export type SaldoDoResponsavel = {
  responsavel: { id: number; nome: string; ativo: boolean };
  saldo: Centavos;
  situacao: SituacaoSaldo;
};

/**
 * RN-ARE-02/03: saldo de cada responsável não titular, em todas as competências, ativo ou com saldo
 * diferente de zero (um inativo com saldo segue visível). Por nome.
 */
export async function calcularSaldos(
  cadastros: Pick<ConsultaCadastros, 'responsaveis'>,
  porResponsavel: ConsultaPorResponsavel,
  acertos: Pick<RepositorioAcertos, 'totaisPorResponsavel'>,
): Promise<SaldoDoResponsavel[]> {
  const [responsaveis, consumo, quitacoes] = await Promise.all([
    cadastros.responsaveis(),
    porResponsavel.totais(),
    acertos.totaisPorResponsavel(),
  ]);
  const consumoDe = new Map(consumo.map((c) => [c.responsavelId, c]));
  const acertosDe = new Map(quitacoes.map((q) => [q.responsavelId, q]));
  const itens: SaldoDoResponsavel[] = [];
  for (const r of responsaveis) {
    if (r.titular) continue;
    const c = consumoDe.get(r.id);
    const q = acertosDe.get(r.id);
    const saldo = saldoAReceber({
      despesas: c?.despesas ?? 0,
      estornos: c?.estornos ?? 0,
      recebidos: q?.recebidos ?? 0,
      pagos: q?.pagos ?? 0,
    });
    if (!r.ativo && saldo === 0) continue;
    itens.push({
      responsavel: { id: r.id, nome: r.nome, ativo: r.ativo },
      saldo,
      situacao: situacaoDoSaldo(saldo),
    });
  }
  return itens;
}

/** Total a receber (RN-ARE-02): soma dos saldos positivos. */
export const totalAReceber = (itens: SaldoDoResponsavel[]): Centavos =>
  somar(...itens.map((i) => Math.max(i.saldo, 0)));
