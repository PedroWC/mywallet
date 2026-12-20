import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import { deDecimal } from '../../../shared-kernel';
import type { ParteDivisao, ParteDivisaoVisao } from '../domain/divisao';
import type { RepositorioDivisoes } from '../domain/repositorios';

/** `usuario_id` em toda consulta e escrita (RN-ISO-01); as FKs compostas da migração 009 repetem a garantia no banco. */
export class DivisaoRepositorioPostgres implements RepositorioDivisoes {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async dosLancamentos(ids: number[]): Promise<Map<number, ParteDivisaoVisao[]>> {
    const mapa = new Map<number, ParteDivisaoVisao[]>();
    if (ids.length === 0) return mapa;
    const linhas = await consultar<{
      lancamento_id: number;
      responsavel_id: number;
      nome: string;
      valor: string;
    }>(
      this.cx,
      `SELECT d.lancamento_id, d.responsavel_id, r.nome, d.valor
       FROM lancamento_divisao d
       JOIN responsavel r ON r.id = d.responsavel_id AND r.usuario_id = d.usuario_id
       WHERE d.usuario_id = $1 AND d.lancamento_id = ANY($2::int[])
       ORDER BY d.lancamento_id, d.id`,
      [this.usuarioId, ids],
    );
    for (const l of linhas) {
      const partes = mapa.get(l.lancamento_id) ?? [];
      partes.push({ responsavelId: l.responsavel_id, nome: l.nome, valor: deDecimal(l.valor) });
      mapa.set(l.lancamento_id, partes);
    }
    return mapa;
  }

  async substituir(lancamentoId: number, partes: readonly ParteDivisao[]): Promise<void> {
    await this.removerVarios([lancamentoId]);
    if (partes.length === 0) return;
    await executar(
      this.cx,
      `INSERT INTO lancamento_divisao (usuario_id, lancamento_id, responsavel_id, valor)
       SELECT $1, $2, x.responsavel_id, x.valor::numeric / 100
       FROM unnest($3::int[], $4::bigint[]) AS x(responsavel_id, valor)`,
      [this.usuarioId, lancamentoId, partes.map((p) => p.responsavelId), partes.map((p) => p.valor)],
    );
  }

  async removerVarios(lancamentoIds: number[]): Promise<void> {
    if (lancamentoIds.length === 0) return;
    await executar(
      this.cx,
      'DELETE FROM lancamento_divisao WHERE usuario_id = $1 AND lancamento_id = ANY($2::int[])',
      [this.usuarioId, lancamentoIds],
    );
  }
}
