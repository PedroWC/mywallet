import oracledb from 'oracledb';
import type { Conexao } from '../../../infra/oracle/conexao';
import { type DataCivil, deDecimalOracle } from '../../../shared-kernel';
import type { Acerto, DadosAcerto, RepositorioAcertos, SentidoAcerto } from '../domain';

type Linha = {
  ID: number;
  RESPONSAVEL_ID: number;
  DATA_ACERTO: string;
  VALOR: number;
  SENTIDO: SentidoAcerto;
  OBSERVACAO: string | null;
};

const COLUNAS = `a.id, a.responsavel_id, TO_CHAR(a.data_acerto, 'YYYY-MM-DD') AS data_acerto, a.valor,
  a.sentido, a.observacao`;

const paraAcerto = (l: Linha): Acerto => ({
  id: l.ID,
  responsavelId: l.RESPONSAVEL_ID,
  data: l.DATA_ACERTO as DataCivil,
  valor: deDecimalOracle(l.VALOR),
  sentido: l.SENTIDO,
  observacao: l.OBSERVACAO,
});

/** `usuario_id = :usuarioId` em toda instrução (RN-ISO-01); valor em centavos só no mapeamento (ADR-03). */
export class AcertoRepositorioOracle implements RepositorioAcertos {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async inserir(d: DadosAcerto): Promise<number> {
    const r = await this.cx.execute(
      `INSERT INTO acerto (usuario_id, responsavel_id, data_acerto, valor, sentido, observacao)
       VALUES (:usuarioId, :responsavelId, TO_DATE(:data, 'YYYY-MM-DD'), (:valor / 100), :sentido, :observacao)
       RETURNING id INTO :id`,
      {
        usuarioId: this.usuarioId,
        responsavelId: d.responsavelId,
        data: d.data,
        valor: d.valor,
        sentido: d.sentido,
        observacao: d.observacao,
        id: { dir: oracledb.BIND_OUT, type: oracledb.NUMBER },
      },
    );
    return (r.outBinds as { id: number[] }).id[0] as number;
  }

  async buscar(id: number): Promise<Acerto | null> {
    const r = await this.cx.execute<Linha>(
      `SELECT ${COLUNAS} FROM acerto a WHERE a.id = :id AND a.usuario_id = :usuarioId`,
      { id, usuarioId: this.usuarioId },
    );
    const l = r.rows?.[0];
    return l ? paraAcerto(l) : null;
  }

  async excluir(id: number): Promise<void> {
    await this.cx.execute('DELETE FROM acerto WHERE id = :id AND usuario_id = :usuarioId', {
      id,
      usuarioId: this.usuarioId,
    });
  }

  async totaisPorResponsavel() {
    const r = await this.cx.execute<{
      RESPONSAVEL_ID: number;
      RECEBIDOS: number | null;
      PAGOS: number | null;
    }>(
      `SELECT a.responsavel_id,
              SUM(CASE WHEN a.sentido = 'RECEBIDO' THEN a.valor END) AS recebidos,
              SUM(CASE WHEN a.sentido = 'PAGO' THEN a.valor END) AS pagos
       FROM acerto a WHERE a.usuario_id = :usuarioId GROUP BY a.responsavel_id`,
      { usuarioId: this.usuarioId },
    );
    return (r.rows ?? []).map((l) => ({
      responsavelId: l.RESPONSAVEL_ID,
      recebidos: deDecimalOracle(l.RECEBIDOS ?? 0),
      pagos: deDecimalOracle(l.PAGOS ?? 0),
    }));
  }

  async doResponsavel(responsavelId: number, limite: number): Promise<Acerto[]> {
    const r = await this.cx.execute<Linha>(
      `SELECT * FROM (
         SELECT ${COLUNAS} FROM acerto a
         WHERE a.usuario_id = :usuarioId AND a.responsavel_id = :responsavelId
         ORDER BY a.data_acerto DESC, a.id DESC
       ) WHERE ROWNUM <= :limite`,
      { usuarioId: this.usuarioId, responsavelId, limite },
    );
    return (r.rows ?? []).map(paraAcerto);
  }
}
