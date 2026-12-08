import { ok, type Result } from '../../../shared-kernel';
import { validarNome } from './nome';

export type GrupoOrcamento = 'NECESSIDADES' | 'DESEJOS' | 'POUPANCA_DIVIDAS';

export interface Categoria {
  id: number;
  nome: string;
  grupoOrcamento: GrupoOrcamento | null;
  ativo: boolean;
}

export type DadosCategoria = Pick<Categoria, 'nome' | 'grupoOrcamento'>;

export function validarCategoria(e: DadosCategoria): Result<DadosCategoria> {
  const nome = validarNome(e.nome);
  if (!nome.ok) return nome;
  return ok({ nome: nome.valor, grupoOrcamento: e.grupoOrcamento });
}
