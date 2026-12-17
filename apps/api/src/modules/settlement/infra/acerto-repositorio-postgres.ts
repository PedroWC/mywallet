import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import { type DataCivil, deDecimal } from '../../../shared-kernel';
import type { Acerto, DadosAcerto, RepositorioAcertos, SentidoAcerto } from '../domain';

type Linha = {
  id: number;
  responsavel_id: number;
  data_acerto: string;
  valor: string;
  sentido: SentidoAcerto;
  observacao: string | null;
};

const COLUNAS = `a.id, a.responsavel_id, to_char(a.data_acerto, 'YYYY-MM-DD') AS data_acerto, a.valor,
  a.sentido, a.observacao`;

const paraAcerto = (l: Linha): Acerto => ({
  id: l.id,
  responsavelId: l.responsavel_id,
  data: l.data_acerto as DataCivil,
  valor: deDecimal(l.valor),
  sentido: l.sentido,
  observacao: l.observacao,
});

/** `usuario_id` em toda instrução (RN-ISO-01); valor em centavos só no mapeamento (ADR-03). */
export class AcertoRepositorioPostgres implements RepositorioAcertos {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async inserir(d: DadosAcerto): Promise<number> {
    const [l] = await consultar<{ id: number }>(
      this.cx,
      `INSERT INTO acerto (usuario_id, responsavel_id, data_acerto, valor, sentido, observacao)
       VALUES ($1, $2, to_date($3, 'YYYY-MM-DD'), ($4::numeric / 100), $5, $6)
       RETURNING id`,
      [this.usuarioId, d.responsavelId, d.data, d.valor, d.sentido, d.observacao],
    );
    return (l as { id: number }).id;
  }

  async buscar(id: number): Promise<Acerto | null> {
    const [l] = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM acerto a WHERE a.id = $1 AND a.usuario_id = $2`,
      [id, this.usuarioId],
    );
    return l ? paraAcerto(l) : null;
  }

  async excluir(id: number): Promise<void> {
    await executar(this.cx, 'DELETE FROM acerto WHERE id = $1 AND usuario_id = $2', [id, this.usuarioId]);
  }

  async totaisPorResponsavel() {
    const r = await consultar<{ responsavel_id: number; recebidos: string | null; pagos: string | null }>(
      this.cx,
      `SELECT a.responsavel_id,
              SUM(CASE WHEN a.sentido = 'RECEBIDO' THEN a.valor END) AS recebidos,
              SUM(CASE WHEN a.sentido = 'PAGO' THEN a.valor END) AS pagos
       FROM acerto a WHERE a.usuario_id = $1 GROUP BY a.responsavel_id`,
      [this.usuarioId],
    );
    return r.map((l) => ({
      responsavelId: l.responsavel_id,
      recebidos: deDecimal(l.recebidos ?? 0),
      pagos: deDecimal(l.pagos ?? 0),
    }));
  }

  async doResponsavel(responsavelId: number, limite: number): Promise<Acerto[]> {
    const r = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM acerto a
       WHERE a.usuario_id = $1 AND a.responsavel_id = $2
       ORDER BY a.data_acerto DESC, a.id DESC
       LIMIT $3`,
      [this.usuarioId, responsavelId, limite],
    );
    return r.map(paraAcerto);
  }
}
