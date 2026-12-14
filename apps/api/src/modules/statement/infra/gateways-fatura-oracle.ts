import type { Conexao } from '../../../infra/oracle/conexao';
import type { FaturaFechadaGateway, VinculoFaturaGateway } from '../../ledger/application/fatura-gateways';

const LOTE_BINDS = 500;

/** Lista `:l0, :l1, …` de um lote, com os binds preenchidos em `binds`. */
function listaDeBinds(ids: number[], binds: Record<string, number>): string {
  return ids
    .map((id, j) => {
      binds[`l${j}`] = id;
      return `:l${j}`;
    })
    .join(', ');
}

/** Executa `fn` por lotes de até 500 ids (limite prático de binds por `IN`). */
async function emLotes(ids: number[], fn: (lote: number[]) => Promise<void>): Promise<void> {
  const unicos = [...new Set(ids)];
  for (let i = 0; i < unicos.length; i += LOTE_BINDS) await fn(unicos.slice(i, i + LOTE_BINDS));
}

/**
 * RN-LAN-09 / HU-22 #1: trava só o lançamento vinculado a item de fatura `FECHADA` do usuário.
 * Construído com `(cx, usuarioId)`; todo SQL filtra `usuario_id` (RN-ISO-01).
 */
export class FaturaFechadaOracle implements FaturaFechadaGateway {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async emFaturaFechada(lancamentoId: number): Promise<boolean> {
    return (await this.emFaturaFechadaVarios([lancamentoId])).has(lancamentoId);
  }

  async travarEVerificar(ids: number[]): Promise<Set<number>> {
    await emLotes(ids, async (lote) => {
      const binds: Record<string, number> = { usuarioId: this.usuarioId };
      const lista = listaDeBinds(lote, binds);
      // `FOR UPDATE` trava as linhas ao abrir o cursor; o ORDER BY só ordena o retorno e não
      // garante a ordem de aquisição. Os casos de uso chamam isto antes de travar o lançamento
      // (fatura → lançamento, como no statement). Com várias faturas (parcelas), duas travas
      // concorrentes ainda podem se cruzar; o Oracle detecta (ORA-00060) e desfaz uma delas.
      await this.cx.execute(
        `SELECT f.id FROM fatura f
          WHERE f.usuario_id = :usuarioId
            AND f.id IN (SELECT fi.fatura_id FROM fatura_item fi
                          WHERE fi.usuario_id = :usuarioId AND fi.lancamento_id IN (${lista}))
          ORDER BY f.id
          FOR UPDATE`,
        binds,
      );
    });
    // Depois da trava, o status lido é o último comitado (fechar/reabrir concorrente já terminou).
    return this.emFaturaFechadaVarios(ids);
  }

  async emFaturaFechadaVarios(ids: number[]): Promise<Set<number>> {
    const fechados = new Set<number>();
    await emLotes(ids, async (lote) => {
      const binds: Record<string, number> = { usuarioId: this.usuarioId };
      const lista = listaDeBinds(lote, binds);
      const r = await this.cx.execute<{ LANCAMENTO_ID: number }>(
        `SELECT fi.lancamento_id FROM fatura_item fi
           JOIN fatura f ON f.id = fi.fatura_id AND f.usuario_id = fi.usuario_id
          WHERE fi.usuario_id = :usuarioId AND f.status = 'FECHADA' AND fi.lancamento_id IN (${lista})`,
        binds,
      );
      for (const l of r.rows ?? []) fechados.add(l.LANCAMENTO_ID);
    });
    return fechados;
  }
}

/**
 * RN-LAN-08: o item de fatura EM CONFERÊNCIA ligado a um destes lançamentos volta a `SO_NA_FATURA`,
 * sem vínculo, sem decisão e sem pontuação (a nota do item fica). Fatura fechada não é tocada: o
 * `ledger` já recusou a alteração antes (RN-LAN-09).
 */
export class VinculoFaturaOracle implements VinculoFaturaGateway {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async desvincular(lancamentoIds: number[]): Promise<void> {
    await emLotes(lancamentoIds, async (lote) => {
      const binds: Record<string, number> = { usuarioId: this.usuarioId };
      const lista = listaDeBinds(lote, binds);
      await this.cx.execute(
        `UPDATE fatura_item fi
            SET fi.lancamento_id = NULL, fi.status = 'SO_NA_FATURA', fi.decisao_usuario = 0, fi.pontuacao = NULL
          WHERE fi.usuario_id = :usuarioId AND fi.lancamento_id IN (${lista})
            AND EXISTS (SELECT 1 FROM fatura f
                         WHERE f.id = fi.fatura_id AND f.usuario_id = fi.usuario_id
                           AND f.status = 'EM_CONFERENCIA')`,
        binds,
      );
    });
  }
}
