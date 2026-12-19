import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import type {
  AbastecimentoVisao,
  Combustivel,
  DadosAbastecimento,
  PontoDoOdometro,
} from '../domain/abastecimento';
import type { PontoDeAbastecimento } from '../domain/estatisticas-veiculo';
import type { RepositorioAbastecimentos, VeiculoParaAbastecimento } from '../domain/repositorios';

type LinhaVisao = {
  lancamento_id: number;
  veiculo_id: number;
  veiculo_nome: string;
  odometro_km: number;
  preco_milesimos: number;
  litros_ml: number;
  combustivel: Combustivel;
  tanque_cheio: boolean;
};

type LinhaPonto = { data: string; odometro_km: number };

const paraPonto = (l: LinhaPonto | undefined): PontoDoOdometro | null =>
  l ? { data: l.data, odometroKm: l.odometro_km } : null;

/**
 * Preço e litros ficam em `numeric(_, 3)` no banco; para dentro e para fora viajam como inteiros
 * (milésimos e mililitros) via `numeric / 1000` e `* 1000`, sem ponto flutuante (ADR-03).
 */
export class AbastecimentoRepositorioPostgres implements RepositorioAbastecimentos {
  constructor(
    private readonly cx: Conexao,
    private readonly usuarioId: number,
  ) {}

  async travarVeiculo(id: number): Promise<VeiculoParaAbastecimento | null> {
    const [l] = await consultar<{
      id: number;
      nome: string;
      ativo: boolean;
      combustivel_padrao: Combustivel;
    }>(
      this.cx,
      'SELECT id, nome, ativo, combustivel_padrao FROM veiculo WHERE id = $1 AND usuario_id = $2 FOR UPDATE',
      [id, this.usuarioId],
    );
    return l ? { id: l.id, nome: l.nome, ativo: l.ativo, combustivelPadrao: l.combustivel_padrao } : null;
  }

  async vizinhos(veiculoId: number, ponto: PontoDoOdometro, excetoLancamentoId: number | null) {
    const base = `SELECT to_char(l.data_lancamento, 'YYYY-MM-DD') AS data, a.odometro_km
       FROM abastecimento a JOIN lancamento l ON l.id = a.lancamento_id AND l.usuario_id = a.usuario_id
       WHERE a.usuario_id = $1 AND a.veiculo_id = $2 AND a.lancamento_id <> $5`;
    const parametros = [this.usuarioId, veiculoId, ponto.data, ponto.odometroKm, excetoLancamentoId ?? -1];
    const [anterior] = await consultar<LinhaPonto>(
      this.cx,
      `${base} AND (l.data_lancamento, a.odometro_km) <= (to_date($3, 'YYYY-MM-DD'), $4)
       ORDER BY l.data_lancamento DESC, a.odometro_km DESC LIMIT 1`,
      parametros,
    );
    const [proximo] = await consultar<LinhaPonto>(
      this.cx,
      `${base} AND (l.data_lancamento, a.odometro_km) > (to_date($3, 'YYYY-MM-DD'), $4)
       ORDER BY l.data_lancamento ASC, a.odometro_km ASC LIMIT 1`,
      parametros,
    );
    return { anterior: paraPonto(anterior), proximo: paraPonto(proximo) };
  }

  async gravar(lancamentoId: number, d: DadosAbastecimento): Promise<void> {
    await executar(
      this.cx,
      `INSERT INTO abastecimento (lancamento_id, usuario_id, veiculo_id, odometro_km, preco_litro, litros,
         combustivel, tanque_cheio)
       VALUES ($1, $2, $3, $4, $5::numeric / 1000, $6::numeric / 1000, $7, $8)
       ON CONFLICT (lancamento_id) DO UPDATE SET veiculo_id = EXCLUDED.veiculo_id,
         odometro_km = EXCLUDED.odometro_km, preco_litro = EXCLUDED.preco_litro, litros = EXCLUDED.litros,
         combustivel = EXCLUDED.combustivel, tanque_cheio = EXCLUDED.tanque_cheio`,
      [
        lancamentoId,
        this.usuarioId,
        d.veiculoId,
        d.odometroKm,
        d.precoLitroMilesimos,
        d.litrosMl,
        d.combustivel,
        d.tanqueCheio,
      ],
    );
  }

  async veiculo(id: number): Promise<{ id: number; nome: string } | null> {
    const [l] = await consultar<{ id: number; nome: string }>(
      this.cx,
      'SELECT id, nome FROM veiculo WHERE id = $1 AND usuario_id = $2',
      [id, this.usuarioId],
    );
    return l ?? null;
  }

  async doVeiculo(veiculoId: number): Promise<PontoDeAbastecimento[]> {
    // `valor` em centavos via numeric exato (bigint volta como texto do driver).
    const linhas = await consultar<{
      lancamento_id: number;
      data: string;
      odometro_km: number;
      litros_ml: number;
      valor: string;
      combustivel: Combustivel;
      tanque_cheio: boolean;
    }>(
      this.cx,
      `SELECT a.lancamento_id, to_char(l.data_lancamento, 'YYYY-MM-DD') AS data, a.odometro_km,
              (a.litros * 1000)::int AS litros_ml, (l.valor * 100)::bigint AS valor,
              a.combustivel, a.tanque_cheio
       FROM abastecimento a JOIN lancamento l ON l.id = a.lancamento_id AND l.usuario_id = a.usuario_id
       WHERE a.usuario_id = $1 AND a.veiculo_id = $2
       ORDER BY l.data_lancamento, a.odometro_km, a.lancamento_id`,
      [this.usuarioId, veiculoId],
    );
    return linhas.map((l) => ({
      lancamentoId: l.lancamento_id,
      data: l.data,
      odometroKm: l.odometro_km,
      litrosMl: l.litros_ml,
      valor: Number(l.valor),
      combustivel: l.combustivel,
      tanqueCheio: l.tanque_cheio,
    }));
  }

  async remover(lancamentoId: number): Promise<void> {
    await executar(this.cx, 'DELETE FROM abastecimento WHERE lancamento_id = $1 AND usuario_id = $2', [
      lancamentoId,
      this.usuarioId,
    ]);
  }

  async dosLancamentos(ids: number[]): Promise<Map<number, AbastecimentoVisao>> {
    if (ids.length === 0) return new Map();
    const linhas = await consultar<LinhaVisao>(
      this.cx,
      `SELECT a.lancamento_id, a.veiculo_id, v.nome AS veiculo_nome, a.odometro_km,
              (a.preco_litro * 1000)::int AS preco_milesimos, (a.litros * 1000)::int AS litros_ml,
              a.combustivel, a.tanque_cheio
       FROM abastecimento a JOIN veiculo v ON v.id = a.veiculo_id AND v.usuario_id = a.usuario_id
       WHERE a.usuario_id = $1 AND a.lancamento_id = ANY($2::int[])`,
      [this.usuarioId, ids],
    );
    return new Map(
      linhas.map((l) => [
        l.lancamento_id,
        {
          lancamentoId: l.lancamento_id,
          veiculoId: l.veiculo_id,
          veiculoNome: l.veiculo_nome,
          odometroKm: l.odometro_km,
          precoLitroMilesimos: l.preco_milesimos,
          litrosMl: l.litros_ml,
          combustivel: l.combustivel,
          tanqueCheio: l.tanque_cheio,
        },
      ]),
    );
  }
}
