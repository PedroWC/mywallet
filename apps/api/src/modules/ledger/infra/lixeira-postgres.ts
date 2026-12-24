import type { Conexao } from '../../../infra/postgres/conexao';
import { ehFilhoExistente, ehViolacaoUnica } from '../../../infra/postgres/erros-postgres';
import { comPontoDeSalvamento, consultar, executar } from '../../../infra/postgres/linhas';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { restauracaoIndisponivel } from '../domain/erros';
import type { LixeiraDeLancamentos } from '../domain/repositorios';

const DA_COPIA = 'FROM lancamento_excluido x WHERE x.usuario_id = $1 AND x.lancamento_id = $2';

/** O que a edição da compra reescreve nas parcelas (RN-PAR-04). */
const VALORES_DA_COMPRA = `jsonb_build_object('valor', p.valor_parcela, 'responsavel', p.responsavel_id,
                                                      'categoria', p.categoria_id)`;

/**
 * Cópia temporária do lançamento excluído (RN-LAN-13 a RN-LAN-18). O banco copia e devolve as linhas inteiras
 * (`to_jsonb` e `jsonb_populate_record`): coluna nova entra sozinha e nenhum valor passa por ponto flutuante.
 * `usuario_id` em toda consulta e escrita (RN-ISO-01). `dados` nunca sai daqui para log ou erro (RNF-09).
 */
export class LixeiraPostgres implements LixeiraDeLancamentos {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async guardar(lancamentoId: number, agora: Date): Promise<void> {
    await executar(
      this.cx,
      `INSERT INTO lancamento_excluido (usuario_id, lancamento_id, dados, excluido_em)
       SELECT l.usuario_id, l.id, jsonb_build_object(
                'lancamento', to_jsonb(l),
                'divisoes', (SELECT COALESCE(jsonb_agg(to_jsonb(d) ORDER BY d.id), '[]') FROM lancamento_divisao d
                              WHERE d.lancamento_id = l.id AND d.usuario_id = l.usuario_id),
                'abastecimento', (SELECT to_jsonb(a) FROM abastecimento a
                                   WHERE a.lancamento_id = l.id AND a.usuario_id = l.usuario_id),
                'etiquetas', (SELECT COALESCE(jsonb_agg(e.etiqueta_id ORDER BY e.etiqueta_id), '[]')
                                FROM lancamento_etiqueta e
                               WHERE e.lancamento_id = l.id AND e.usuario_id = l.usuario_id),
                'parcelamento', (SELECT ${VALORES_DA_COMPRA} FROM parcelamento p
                                  WHERE p.id = l.parcelamento_id AND p.usuario_id = l.usuario_id)),
              $3
         FROM lancamento l WHERE l.usuario_id = $1 AND l.id = $2
       ON CONFLICT (usuario_id, lancamento_id)
         DO UPDATE SET dados = EXCLUDED.dados, excluido_em = EXCLUDED.excluido_em`,
      [this.usuarioId, lancamentoId, agora],
    );
  }

  async excluidoEm(lancamentoId: number): Promise<Date | null> {
    const [l] = await consultar<{ excluido_em: Date }>(
      this.cx,
      `SELECT x.excluido_em ${DA_COPIA} FOR UPDATE`,
      [this.usuarioId, lancamentoId],
    );
    return l?.excluido_em ?? null;
  }

  async restaurar(lancamentoId: number): Promise<Result<void>> {
    if (await this.compraMudouDepois(lancamentoId)) return falha(restauracaoIndisponivel());
    try {
      const voltou = await comPontoDeSalvamento(this.cx, () => this.reinserir(lancamentoId));
      return voltou ? ok(undefined) : falha(naoEncontrado());
    } catch (e) {
      // Dependência que sumiu (chave estrangeira) ou lugar ocupado (índice único): RN-LAN-16.
      if (ehFilhoExistente(e) || ehViolacaoUnica(e)) return falha(restauracaoIndisponivel());
      throw e;
    }
  }

  /**
   * O parcelamento cancelado ou editado continua na tabela, então a chave estrangeira não o barra: a parcela
   * voltaria a uma compra cancelada ou com os valores antigos. A trava espera a mudança em andamento, que tem o
   * parcelamento com `FOR UPDATE`.
   */
  private async compraMudouDepois(lancamentoId: number): Promise<boolean> {
    const [l] = await consultar<{ mudou: boolean | null }>(
      this.cx,
      `SELECT p.cancelado_em > x.excluido_em
                OR x.dados->'parcelamento' IS DISTINCT FROM ${VALORES_DA_COMPRA} AS mudou
         FROM lancamento_excluido x
         JOIN parcelamento p ON p.id = (x.dados->'lancamento'->>'parcelamento_id')::int
                            AND p.usuario_id = x.usuario_id
        WHERE x.usuario_id = $1 AND x.lancamento_id = $2
          FOR KEY SHARE OF p`,
      [this.usuarioId, lancamentoId],
    );
    return l?.mudou === true;
  }

  private async reinserir(lancamentoId: number): Promise<boolean> {
    const chave = [this.usuarioId, lancamentoId];
    // RN-LAN-15: volta não conferido; o item da fatura já foi solto na exclusão (RN-LAN-08).
    const inseridos = await executar(
      this.cx,
      `INSERT INTO lancamento OVERRIDING SYSTEM VALUE
       SELECT (jsonb_populate_record(NULL::lancamento,
                 x.dados->'lancamento' || '{"conferido": false, "conferido_em": null}')).* ${DA_COPIA}`,
      chave,
    );
    if (inseridos === 0) return false;
    await executar(
      this.cx,
      `INSERT INTO lancamento_divisao OVERRIDING SYSTEM VALUE
       SELECT d.* FROM lancamento_excluido x,
              jsonb_populate_recordset(NULL::lancamento_divisao, x.dados->'divisoes') d
        WHERE x.usuario_id = $1 AND x.lancamento_id = $2`,
      chave,
    );
    await executar(
      this.cx,
      `INSERT INTO abastecimento
       SELECT (jsonb_populate_record(NULL::abastecimento, x.dados->'abastecimento')).* ${DA_COPIA}
          AND jsonb_typeof(x.dados->'abastecimento') = 'object'`,
      chave,
    );
    // Só as etiquetas que ainda existem; a trava impede que uma suma entre a leitura e a gravação.
    await executar(
      this.cx,
      `INSERT INTO lancamento_etiqueta (usuario_id, lancamento_id, etiqueta_id)
       SELECT e.usuario_id, x.lancamento_id, e.id
         FROM lancamento_excluido x
         JOIN etiqueta e ON e.usuario_id = x.usuario_id AND x.dados->'etiquetas' @> to_jsonb(e.id)
        WHERE x.usuario_id = $1 AND x.lancamento_id = $2
          FOR KEY SHARE OF e`,
      chave,
    );
    await executar(
      this.cx,
      'DELETE FROM lancamento_excluido WHERE usuario_id = $1 AND lancamento_id = $2',
      chave,
    );
    return true;
  }
}
