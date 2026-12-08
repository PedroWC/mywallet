import type { Conexao } from '../../../infra/oracle/conexao';
import { ehViolacaoUnica } from '../../../infra/oracle/erros-oracle';
import type { RepositorioIdempotencia } from '../domain/repositorios';

export class IdempotenciaRepositorioOracle implements RepositorioIdempotencia {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  /** O INSERT espera a transação concorrente; após o commit dela, vem ORA-00001. */
  async reservar(
    chave: string,
    hash: string,
  ): Promise<{ reservada: true } | { reservada: false; hash: string; lancamentoId: number | null }> {
    try {
      await this.cx.execute(
        'INSERT INTO idempotencia (usuario_id, chave, hash_corpo) VALUES (:usuarioId, :chave, :hash)',
        { usuarioId: this.usuarioId, chave, hash },
      );
      return { reservada: true };
    } catch (erro) {
      if (!ehViolacaoUnica(erro)) throw erro;
    }
    const r = await this.cx.execute<{ HASH_CORPO: string; LANCAMENTO_ID: number | null }>(
      'SELECT hash_corpo, lancamento_id FROM idempotencia WHERE usuario_id = :usuarioId AND chave = :chave',
      { usuarioId: this.usuarioId, chave },
    );
    const l = r.rows?.[0];
    if (!l) throw new Error('Reserva de idempotência inexistente após violação de unicidade.');
    return { reservada: false, hash: l.HASH_CORPO.trim(), lancamentoId: l.LANCAMENTO_ID };
  }

  async vincular(chave: string, lancamentoId: number): Promise<void> {
    await this.cx.execute(
      `UPDATE idempotencia SET lancamento_id = :lancamentoId
       WHERE usuario_id = :usuarioId AND chave = :chave`,
      { lancamentoId, usuarioId: this.usuarioId, chave },
    );
  }
}
