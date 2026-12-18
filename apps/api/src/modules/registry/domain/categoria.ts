import { ok, type Result } from '../../../shared-kernel';
import { validarNome } from './nome';

export type GrupoOrcamento = 'NECESSIDADES' | 'DESEJOS' | 'POUPANCA_DIVIDAS';

export interface Categoria {
  id: number;
  nome: string;
  grupoOrcamento: GrupoOrcamento | null;
  /** Categoria de combustível: o formulário oferece o bloco de abastecimento (RN-VEI). */
  combustivel: boolean;
  ativo: boolean;
}

export type DadosCategoria = Pick<Categoria, 'nome' | 'grupoOrcamento' | 'combustivel'>;

export function validarCategoria(e: DadosCategoria): Result<DadosCategoria> {
  const nome = validarNome(e.nome);
  if (!nome.ok) return nome;
  return ok({ nome: nome.valor, grupoOrcamento: e.grupoOrcamento, combustivel: e.combustivel });
}
