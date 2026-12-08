import type { Relogio } from '../../../shared-kernel';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import type { ConsultaResumoMes } from '../domain';

export interface DepsBudget<Cx> {
  consulta: (cx: Cx, usuarioId: number) => ConsultaResumoMes;
  cadastros: (cx: Cx, usuarioId: number) => Pick<ConsultaCadastros, 'preferencias'>;
  relogio: Relogio;
}
