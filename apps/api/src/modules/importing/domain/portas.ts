import type { Result } from '../../../shared-kernel';
import type { PlanilhaLida } from './planilha';

export interface LeitorDePlanilha {
  ler(bytes: Uint8Array): Promise<Result<PlanilhaLida>>;
}
