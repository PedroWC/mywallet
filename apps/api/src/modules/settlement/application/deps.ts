import type { Relogio } from '../../../shared-kernel';
import type { ConsultaPorResponsavel } from '../../ledger/application/consulta-por-responsavel';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import type { RepositoriosSettlement } from '../domain';

export interface DepsSettlement<Cx> {
  repos: (cx: Cx, usuarioId: number) => RepositoriosSettlement;
  cadastros: (cx: Cx, usuarioId: number) => Pick<ConsultaCadastros, 'responsavel' | 'responsaveis' | 'fuso'>;
  /** Consumo por responsável, vindo do `ledger` (o `settlement` não lê `lancamento`). */
  porResponsavel: (cx: Cx, usuarioId: number) => ConsultaPorResponsavel;
  relogio: Relogio;
  sha256: (texto: string) => string;
}
