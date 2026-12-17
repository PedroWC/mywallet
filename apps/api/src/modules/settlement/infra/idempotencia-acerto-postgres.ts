import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import type { RepositorioIdempotenciaAcerto } from '../domain';

/** Mesma tabela `idempotencia` dos lançamentos (coluna `acerto_id`); chave única por usuário. */
export class IdempotenciaAcertoPostgres implements RepositorioIdempotenciaAcerto {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  /** O INSERT espera a transação concorrente; após o commit dela, não insere (ON CONFLICT). */
  async reservar(
    chave: string,
    hash: string,
  ): Promise<{ reservada: true } | { reservada: false; hash: string; acertoId: number | null }> {
    const inseridas = await executar(
      this.cx,
      `INSERT INTO idempotencia (usuario_id, chave, hash_corpo) VALUES ($1, $2, $3)
       ON CONFLICT (usuario_id, chave) DO NOTHING`,
      [this.usuarioId, chave, hash],
    );
    if (inseridas === 1) return { reservada: true };
    const [l] = await consultar<{ hash_corpo: string; acerto_id: number | null }>(
      this.cx,
      'SELECT hash_corpo, acerto_id FROM idempotencia WHERE usuario_id = $1 AND chave = $2',
      [this.usuarioId, chave],
    );
    if (!l) throw new Error('Reserva de idempotência inexistente após violação de unicidade.');
    return { reservada: false, hash: l.hash_corpo.trim(), acertoId: l.acerto_id };
  }

  async vincular(chave: string, acertoId: number): Promise<void> {
    await executar(this.cx, 'UPDATE idempotencia SET acerto_id = $1 WHERE usuario_id = $2 AND chave = $3', [
      acertoId,
      this.usuarioId,
      chave,
    ]);
  }
}
