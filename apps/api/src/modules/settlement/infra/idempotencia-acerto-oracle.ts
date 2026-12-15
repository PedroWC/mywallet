import type { Conexao } from '../../../infra/oracle/conexao';
import { ehViolacaoUnica } from '../../../infra/oracle/erros-oracle';
import type { RepositorioIdempotenciaAcerto } from '../domain';

/** Mesma tabela `idempotencia` dos lançamentos (migração 006: `acerto_id`); chave única por usuário. */
export class IdempotenciaAcertoOracle implements RepositorioIdempotenciaAcerto {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  /** O INSERT espera a transação concorrente; após o commit dela, vem ORA-00001. */
  async reservar(
    chave: string,
    hash: string,
  ): Promise<{ reservada: true } | { reservada: false; hash: string; acertoId: number | null }> {
    try {
      await this.cx.execute(
        'INSERT INTO idempotencia (usuario_id, chave, hash_corpo) VALUES (:usuarioId, :chave, :hash)',
        { usuarioId: this.usuarioId, chave, hash },
      );
      return { reservada: true };
    } catch (erro) {
      if (!ehViolacaoUnica(erro)) throw erro;
    }
    const r = await this.cx.execute<{ HASH_CORPO: string; ACERTO_ID: number | null }>(
      'SELECT hash_corpo, acerto_id FROM idempotencia WHERE usuario_id = :usuarioId AND chave = :chave',
      { usuarioId: this.usuarioId, chave },
    );
    const l = r.rows?.[0];
    if (!l) throw new Error('Reserva de idempotência inexistente após violação de unicidade.');
    return { reservada: false, hash: l.HASH_CORPO.trim(), acertoId: l.ACERTO_ID };
  }

  async vincular(chave: string, acertoId: number): Promise<void> {
    await this.cx.execute(
      `UPDATE idempotencia SET acerto_id = :acertoId WHERE usuario_id = :usuarioId AND chave = :chave`,
      { acertoId, usuarioId: this.usuarioId, chave },
    );
  }
}
