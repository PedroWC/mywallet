import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import type { FaturaFechadaGateway, VinculoFaturaGateway } from '../../ledger/application/fatura-gateways';

/**
 * RN-LAN-09 / HU-22 #1: trava só o lançamento vinculado a item de fatura `FECHADA` do usuário.
 * Construído com `(cx, usuarioId)`; todo SQL filtra `usuario_id` (RN-ISO-01).
 */
export class FaturaFechadaPostgres implements FaturaFechadaGateway {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async emFaturaFechada(lancamentoId: number): Promise<boolean> {
    return (await this.emFaturaFechadaVarios([lancamentoId])).has(lancamentoId);
  }

  async travarEVerificar(ids: number[]): Promise<Set<number>> {
    // Trava as faturas em ordem de id. Os casos de uso chamam isto antes de travar o lançamento
    // (fatura → lançamento, como no statement). Se duas travas concorrentes se cruzarem, o PostgreSQL
    // detecta o deadlock (40P01) e desfaz uma delas.
    await consultar(
      this.cx,
      `SELECT f.id FROM fatura f
        WHERE f.usuario_id = $1
          AND f.id IN (SELECT fi.fatura_id FROM fatura_item fi
                        WHERE fi.usuario_id = $1 AND fi.lancamento_id = ANY($2::int[]))
        ORDER BY f.id
        FOR UPDATE`,
      [this.usuarioId, ids],
    );
    // Depois da trava, o status lido é o último comitado (fechar/reabrir concorrente já terminou).
    return this.emFaturaFechadaVarios(ids);
  }

  async emFaturaFechadaVarios(ids: number[]): Promise<Set<number>> {
    const r = await consultar<{ lancamento_id: number }>(
      this.cx,
      `SELECT fi.lancamento_id FROM fatura_item fi
         JOIN fatura f ON f.id = fi.fatura_id AND f.usuario_id = fi.usuario_id
        WHERE fi.usuario_id = $1 AND f.status = 'FECHADA' AND fi.lancamento_id = ANY($2::int[])`,
      [this.usuarioId, ids],
    );
    return new Set(r.map((l) => l.lancamento_id));
  }
}

/**
 * RN-LAN-08: o item de fatura EM CONFERÊNCIA ligado a um destes lançamentos volta a `SO_NA_FATURA`,
 * sem vínculo, sem decisão e sem pontuação (a nota do item fica). Fatura fechada não é tocada: o
 * `ledger` já recusou a alteração antes (RN-LAN-09).
 */
export class VinculoFaturaPostgres implements VinculoFaturaGateway {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async desvincular(lancamentoIds: number[]): Promise<void> {
    await executar(
      this.cx,
      `UPDATE fatura_item fi
          SET lancamento_id = NULL, status = 'SO_NA_FATURA', decisao_usuario = false, pontuacao = NULL
        WHERE fi.usuario_id = $1 AND fi.lancamento_id = ANY($2::int[])
          AND EXISTS (SELECT 1 FROM fatura f
                       WHERE f.id = fi.fatura_id AND f.usuario_id = fi.usuario_id
                         AND f.status = 'EM_CONFERENCIA')`,
      [this.usuarioId, lancamentoIds],
    );
  }
}
