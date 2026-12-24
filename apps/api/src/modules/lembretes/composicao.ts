import type { Conexao } from '../../infra/postgres/conexao';
import type { LeituraParaLembretes, PortasDeLembrete } from './domain/portas';
import { contasPostgres } from './infra/contas-postgres';
import { registroPostgres } from './infra/registro-postgres';

/** Junta a leitura que vem dos outros módulos com o que é próprio dos lembretes. */
export function portasDeLembrete(leitura: LeituraParaLembretes<Conexao>): PortasDeLembrete<Conexao> {
  return { ...leitura, ...contasPostgres, ...registroPostgres };
}
