import type { Relogio } from '../../../shared-kernel';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import type { ConsultaAReceber } from '../../settlement/application/consulta-a-receber';
import type { ConsultaResumoMes } from '../domain';

export interface DepsBudget<Cx> {
  consulta: (cx: Cx, usuarioId: number) => ConsultaResumoMes;
  cadastros: (cx: Cx, usuarioId: number) => Pick<ConsultaCadastros, 'preferencias'>;
  /** Total "a receber" vem do `settlement` (RN-ARE-02); o `budget` não lê `acerto`. */
  aReceber: (cx: Cx, usuarioId: number) => ConsultaAReceber;
  relogio: Relogio;
}
