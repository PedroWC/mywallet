import type { GuardaDeCota } from '../../../application/cota';
import type { Relogio } from '../../../shared-kernel';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import type { ConsultaAReceber } from '../../settlement/application/consulta-a-receber';
import type {
  ConsultaAnual,
  ConsultaReserva,
  ConsultaResumoMes,
  RepositorioMetas,
  RepositorioTetos,
} from '../domain';

export interface DepsBudget<Cx> {
  guarda: Pick<GuardaDeCota<Cx>, 'garantirFuncionalidade'>;
  consulta: (cx: Cx, usuarioId: number) => ConsultaResumoMes;
  cadastros: (
    cx: Cx,
    usuarioId: number,
  ) => Pick<ConsultaCadastros, 'preferencias' | 'categoria' | 'categorias'>;
  /** Total "a receber" vem do `settlement` (RN-ARE-02); o `budget` não lê `acerto`. */
  aReceber: (cx: Cx, usuarioId: number) => ConsultaAReceber;
  reserva: (cx: Cx, usuarioId: number) => ConsultaReserva;
  anual: (cx: Cx, usuarioId: number) => ConsultaAnual;
  metas: (cx: Cx, usuarioId: number) => RepositorioMetas;
  tetos: (cx: Cx, usuarioId: number) => RepositorioTetos;
  relogio: Relogio;
}
