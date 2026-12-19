import type { Result } from '../../../shared-kernel';
import { ok } from '../../../shared-kernel';
import { validarNome } from './nome';

export type Combustivel = 'GASOLINA' | 'ETANOL' | 'DIESEL' | 'GNV' | 'OUTRO';

export interface Veiculo {
  id: number;
  nome: string;
  combustivelPadrao: Combustivel;
  ativo: boolean;
}

export type DadosVeiculo = Pick<Veiculo, 'nome' | 'combustivelPadrao'>;

/** RN-VEI-01: placa, chassi e modelo não são guardados; só apelido e combustível padrão (RNF-11). */
export function validarVeiculo(e: DadosVeiculo): Result<DadosVeiculo> {
  const nome = validarNome(e.nome);
  if (!nome.ok) return nome;
  return ok({ nome: nome.valor, combustivelPadrao: e.combustivelPadrao });
}
