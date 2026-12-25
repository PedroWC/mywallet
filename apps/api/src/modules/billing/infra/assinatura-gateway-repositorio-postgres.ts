import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar, type Parametro } from '../../../infra/postgres/linhas';
import { deDecimal, paraDecimal } from '../../../shared-kernel';
import type { AssinaturaGateway, StatusDaAssinaturaNoGateway } from '../domain/cobranca';
import type {
  MudancaDaAssinatura,
  NovaAssinaturaGateway,
  RepositorioAssinaturasGateway,
} from '../domain/repositorios';
import { montarSet } from './cobranca-repositorio-postgres';

type Linha = {
  id: number;
  referencia: string;
  usuario_id: number | null;
  plano_id: number;
  preapproval_id: string | null;
  valor: string;
  status: StatusDaAssinaturaNoGateway;
  link: string | null;
  criado_em: Date;
  expira_em: Date | null;
  versao_gateway: Date | null;
  cancelada_em: Date | null;
};

const COLUNAS =
  'id, referencia, usuario_id, plano_id, preapproval_id, valor, status, link, criado_em, expira_em, versao_gateway, cancelada_em';
const VIVA = "status IN ('PENDENTE', 'AUTORIZADA', 'PAUSADA')";

const COLUNA_DA_MUDANCA: Record<keyof MudancaDaAssinatura, string> = {
  status: 'status',
  preapprovalId: 'preapproval_id',
  link: 'link',
  versaoGateway: 'versao_gateway',
  canceladaEm: 'cancelada_em',
};

export class AssinaturaGatewayRepositorioPostgres implements RepositorioAssinaturasGateway {
  constructor(private readonly cx: Conexao) {}

  async criar(d: NovaAssinaturaGateway, agora: Date): Promise<number> {
    const [l] = await consultar<{ id: number }>(
      this.cx,
      `INSERT INTO assinatura_gateway (referencia, usuario_id, plano_id, valor, expira_em, criado_em)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id`,
      [d.referencia, d.usuarioId, d.planoId, paraDecimal(d.valor), d.expiraEm, agora],
    );
    return (l as { id: number }).id;
  }

  async mudar(id: number, m: MudancaDaAssinatura): Promise<void> {
    const { set, valores } = montarSet(COLUNA_DA_MUDANCA, m);
    if (set === '') return;
    await executar(this.cx, `UPDATE assinatura_gateway SET ${set} WHERE id = $1`, [id, ...valores]);
  }

  porId(id: number): Promise<AssinaturaGateway | null> {
    return this.uma('id = $1', id);
  }

  porIdParaAtualizar(id: number): Promise<AssinaturaGateway | null> {
    return this.uma('id = $1 FOR UPDATE', id);
  }

  porReferencia(referencia: string): Promise<AssinaturaGateway | null> {
    return this.uma('referencia = $1', referencia);
  }

  porPreapproval(preapprovalId: string): Promise<AssinaturaGateway | null> {
    return this.uma('preapproval_id = $1', preapprovalId);
  }

  viva(usuarioId: number): ReturnType<RepositorioAssinaturasGateway['viva']> {
    // O filtro `VIVA` garante o status; o tipo da linha não sabe disso.
    return this.uma(`usuario_id = $1 AND ${VIVA}`, usuarioId) as ReturnType<
      RepositorioAssinaturasGateway['viva']
    >;
  }

  aConferir(): Promise<AssinaturaGateway[]> {
    return this.varias(`preapproval_id IS NOT NULL AND ${VIVA} ORDER BY id`, []);
  }

  private async uma(condicao: string, valor: Parametro): Promise<AssinaturaGateway | null> {
    return (await this.varias(condicao, [valor]))[0] ?? null;
  }

  private async varias(condicao: string, valores: Parametro[]): Promise<AssinaturaGateway[]> {
    const linhas = await consultar<Linha>(
      this.cx,
      `SELECT ${COLUNAS} FROM assinatura_gateway WHERE ${condicao}`,
      valores,
    );
    return linhas.map((l) => ({
      id: l.id,
      referencia: l.referencia,
      usuarioId: l.usuario_id,
      planoId: l.plano_id,
      preapprovalId: l.preapproval_id,
      valor: deDecimal(l.valor),
      status: l.status,
      link: l.link,
      criadoEm: l.criado_em,
      expiraEm: l.expira_em,
      versaoGateway: l.versao_gateway,
      canceladaEm: l.cancelada_em,
    }));
  }
}
