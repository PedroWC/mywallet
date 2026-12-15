import type { Centavos } from '../../../shared-kernel';
import type { ConsultaPorResponsavel } from '../../ledger/application/consulta-por-responsavel';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import type { RepositorioAcertos } from '../domain';
import { calcularSaldos, totalAReceber } from './saldos';

/** Porta do `settlement` para o `budget` (S-04): total a receber, na conexão e no retrato da consulta. */
export interface ConsultaAReceber {
  totalAReceber(): Promise<Centavos>;
}

export class ConsultaAReceberPadrao implements ConsultaAReceber {
  constructor(
    private readonly cadastros: Pick<ConsultaCadastros, 'responsaveis'>,
    private readonly porResponsavel: ConsultaPorResponsavel,
    private readonly acertos: Pick<RepositorioAcertos, 'totaisPorResponsavel'>,
  ) {}

  async totalAReceber(): Promise<Centavos> {
    return totalAReceber(await calcularSaldos(this.cadastros, this.porResponsavel, this.acertos));
  }
}
