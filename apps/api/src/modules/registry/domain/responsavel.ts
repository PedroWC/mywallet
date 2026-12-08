import { falha, ok, type Result } from '../../../shared-kernel';
import { titularProtegido } from './erros';

export interface Responsavel {
  id: number;
  nome: string;
  titular: boolean;
  ativo: boolean;
}

export type DadosResponsavel = Pick<Responsavel, 'nome' | 'titular'>;

/** RN-CAD-01: o titular não pode ser excluído nem inativado. */
export function verificarTitularProtegido(r: Pick<Responsavel, 'titular'>): Result<void> {
  return r.titular ? falha(titularProtegido()) : ok(undefined);
}
