import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import type { RepositorioIdempotencia } from '../domain/repositorios';

export class IdempotenciaRepositorioPostgres implements RepositorioIdempotencia {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  /** O INSERT espera a transação concorrente; após o commit dela, não insere (ON CONFLICT). */
  async reservar(
    chave: string,
    hash: string,
  ): Promise<{ reservada: true } | { reservada: false; hash: string; lancamentoId: number | null }> {
    const inseridas = await executar(
      this.cx,
      `INSERT INTO idempotencia (usuario_id, chave, hash_corpo) VALUES ($1, $2, $3)
       ON CONFLICT (usuario_id, chave) DO NOTHING`,
      [this.usuarioId, chave, hash],
    );
    if (inseridas === 1) return { reservada: true };
    const [l] = await consultar<{ hash_corpo: string; lancamento_id: number | null }>(
      this.cx,
      'SELECT hash_corpo, lancamento_id FROM idempotencia WHERE usuario_id = $1 AND chave = $2',
      [this.usuarioId, chave],
    );
    if (!l) throw new Error('Reserva de idempotência inexistente após violação de unicidade.');
    return { reservada: false, hash: l.hash_corpo.trim(), lancamentoId: l.lancamento_id };
  }

  async vincular(chave: string, lancamentoId: number): Promise<void> {
    await executar(
      this.cx,
      'UPDATE idempotencia SET lancamento_id = $1 WHERE usuario_id = $2 AND chave = $3',
      [lancamentoId, this.usuarioId, chave],
    );
  }
}
