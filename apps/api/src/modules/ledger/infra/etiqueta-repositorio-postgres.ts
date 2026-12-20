import { MAX_ETIQUETAS_POR_LANCAMENTO } from '@extrato/shared';
import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import { deDecimal } from '../../../shared-kernel';
import type { EtiquetaResumo, EtiquetaVisao } from '../domain/etiqueta';
import type { RepositorioEtiquetas } from '../domain/repositorios';

/** `usuario_id` em toda consulta e escrita (RN-ISO-01); as FKs compostas da migração 010 repetem a garantia no banco. */
export class EtiquetaRepositorioPostgres implements RepositorioEtiquetas {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  private async travar(): Promise<void> {
    await executar(this.cx, 'SELECT 1 FROM usuario WHERE id = $1 FOR UPDATE', [this.usuarioId]);
  }

  async listar(): Promise<EtiquetaResumo[]> {
    // Total = valor inteiro do lançamento, sem olhar a divisão (RN-ETQ-03): DESPESA soma, ESTORNO subtrai.
    const linhas = await consultar<{ id: number; nome: string; quantidade: string; total: string }>(
      this.cx,
      `SELECT e.id, e.nome,
              count(l.id) AS quantidade,
              COALESCE(sum(CASE l.tipo WHEN 'DESPESA' THEN l.valor WHEN 'ESTORNO' THEN -l.valor ELSE 0 END), 0) AS total
       FROM etiqueta e
       LEFT JOIN lancamento_etiqueta le ON le.etiqueta_id = e.id AND le.usuario_id = e.usuario_id
       LEFT JOIN lancamento l ON l.id = le.lancamento_id AND l.usuario_id = le.usuario_id
       WHERE e.usuario_id = $1
       GROUP BY e.id, e.nome, e.nome_normalizado
       ORDER BY e.nome_normalizado, e.id`,
      [this.usuarioId],
    );
    return linhas.map((l) => ({
      id: l.id,
      nome: l.nome,
      quantidade: Number(l.quantidade),
      total: deDecimal(l.total),
    }));
  }

  async contar(): Promise<number> {
    await this.travar();
    const [l] = await consultar<{ n: string }>(
      this.cx,
      'SELECT count(*) AS n FROM etiqueta WHERE usuario_id = $1',
      [this.usuarioId],
    );
    return Number(l?.n ?? 0);
  }

  async buscar(id: number): Promise<EtiquetaVisao | null> {
    const [l] = await consultar<EtiquetaVisao>(
      this.cx,
      'SELECT id, nome FROM etiqueta WHERE id = $1 AND usuario_id = $2',
      [id, this.usuarioId],
    );
    return l ?? null;
  }

  async criar(nome: string, normalizado: string): Promise<EtiquetaVisao> {
    const [l] = await consultar<EtiquetaVisao>(
      this.cx,
      'INSERT INTO etiqueta (usuario_id, nome, nome_normalizado) VALUES ($1, $2, $3) RETURNING id, nome',
      [this.usuarioId, nome, normalizado],
    );
    if (!l) throw new Error('INSERT de etiqueta sem retorno');
    return l;
  }

  async renomear(id: number, nome: string, normalizado: string): Promise<EtiquetaVisao | null> {
    const [l] = await consultar<EtiquetaVisao>(
      this.cx,
      `UPDATE etiqueta SET nome = $3, nome_normalizado = $4
       WHERE id = $1 AND usuario_id = $2 RETURNING id, nome`,
      [id, this.usuarioId, nome, normalizado],
    );
    return l ?? null;
  }

  async nomeEmUso(normalizado: string, exceto?: number): Promise<boolean> {
    await this.travar();
    const [l] = await consultar<{ existe: boolean }>(
      this.cx,
      `SELECT EXISTS (
         SELECT 1 FROM etiqueta
         WHERE usuario_id = $1 AND nome_normalizado = $2 AND ($3::int IS NULL OR id <> $3::int)
       ) AS existe`,
      [this.usuarioId, normalizado, exceto ?? null],
    );
    return l?.existe ?? false;
  }

  async excluir(id: number): Promise<boolean> {
    // Os vínculos saem por `ON DELETE CASCADE`; os lançamentos ficam (RN-ETQ-04).
    const n = await executar(this.cx, 'DELETE FROM etiqueta WHERE id = $1 AND usuario_id = $2', [
      id,
      this.usuarioId,
    ]);
    return n > 0;
  }

  async existentes(ids: number[]): Promise<number[]> {
    if (ids.length === 0) return [];
    const linhas = await consultar<{ id: number }>(
      this.cx,
      'SELECT id FROM etiqueta WHERE usuario_id = $1 AND id = ANY($2::int[])',
      [this.usuarioId, ids],
    );
    return linhas.map((l) => l.id);
  }

  async dosLancamentos(lancamentoIds: number[]): Promise<Map<number, EtiquetaVisao[]>> {
    const mapa = new Map<number, EtiquetaVisao[]>();
    if (lancamentoIds.length === 0) return mapa;
    const linhas = await consultar<{ lancamento_id: number; id: number; nome: string }>(
      this.cx,
      `SELECT le.lancamento_id, e.id, e.nome
       FROM lancamento_etiqueta le
       JOIN etiqueta e ON e.id = le.etiqueta_id AND e.usuario_id = le.usuario_id
       WHERE le.usuario_id = $1 AND le.lancamento_id = ANY($2::int[])
       ORDER BY le.lancamento_id, e.nome_normalizado, e.id`,
      [this.usuarioId, lancamentoIds],
    );
    for (const l of linhas) {
      const lista = mapa.get(l.lancamento_id) ?? [];
      lista.push({ id: l.id, nome: l.nome });
      mapa.set(l.lancamento_id, lista);
    }
    return mapa;
  }

  async substituir(lancamentoId: number, etiquetaIds: readonly number[]): Promise<void> {
    await executar(this.cx, 'DELETE FROM lancamento_etiqueta WHERE usuario_id = $1 AND lancamento_id = $2', [
      this.usuarioId,
      lancamentoId,
    ]);
    if (etiquetaIds.length === 0) return;
    await executar(
      this.cx,
      `INSERT INTO lancamento_etiqueta (usuario_id, lancamento_id, etiqueta_id)
       SELECT $1, $2, x FROM unnest($3::int[]) AS x`,
      [this.usuarioId, lancamentoId, [...etiquetaIds]],
    );
  }

  async adicionarEmLote(lancamentoIds: number[], etiquetaId: number): Promise<number> {
    return executar(
      this.cx,
      `INSERT INTO lancamento_etiqueta (usuario_id, lancamento_id, etiqueta_id)
       SELECT $1, x, $3 FROM unnest($2::int[]) AS x
       ON CONFLICT (lancamento_id, etiqueta_id) DO NOTHING`,
      [this.usuarioId, lancamentoIds, etiquetaId],
    );
  }

  async removerEmLote(lancamentoIds: number[], etiquetaId: number): Promise<number> {
    return executar(
      this.cx,
      `DELETE FROM lancamento_etiqueta
       WHERE usuario_id = $1 AND etiqueta_id = $3 AND lancamento_id = ANY($2::int[])`,
      [this.usuarioId, lancamentoIds, etiquetaId],
    );
  }

  async lancamentosNoLimite(lancamentoIds: number[], etiquetaId: number): Promise<number[]> {
    const linhas = await consultar<{ lancamento_id: number }>(
      this.cx,
      `SELECT lancamento_id FROM lancamento_etiqueta
       WHERE usuario_id = $1 AND lancamento_id = ANY($2::int[])
         AND lancamento_id NOT IN (SELECT lancamento_id FROM lancamento_etiqueta WHERE usuario_id = $1 AND etiqueta_id = $3)
       GROUP BY lancamento_id HAVING count(*) >= $4`,
      [this.usuarioId, lancamentoIds, etiquetaId, MAX_ETIQUETAS_POR_LANCAMENTO],
    );
    return linhas.map((l) => l.lancamento_id);
  }
}
