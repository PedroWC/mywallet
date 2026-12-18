import { carregarAmbiente } from '../../../config/ambiente';
import { criarPool } from '../../../infra/postgres/pool';

/**
 * `bun run erros:resumo [--limite N] [--ate AAAA-MM-DD] [--limpar]`: agrupa os relatos de falha do
 * navegador (M-14) por mensagem e rota para triagem. Só lê `erro_cliente` (sem dado de usuário);
 * `--limpar` apaga o que já foi triado (anterior ao fim do dia de `--ate`, ou tudo sem `--ate`).
 */
const argumentos = process.argv.slice(2);
const valorDe = (flag: string): string | undefined => {
  const i = argumentos.indexOf(flag);
  return i >= 0 ? argumentos[i + 1] : undefined;
};
const limite = Number.parseInt(valorDe('--limite') ?? '20', 10);
const ate = valorDe('--ate');
if (!Number.isInteger(limite) || limite < 1 || limite > 500) {
  console.error('--limite deve ser um inteiro entre 1 e 500');
  process.exit(2);
}
if (ate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(ate)) {
  console.error('--ate deve ser uma data AAAA-MM-DD');
  process.exit(2);
}

const ambiente = carregarAmbiente(process.env);
const pool = criarPool(ambiente.DATABASE_URL, { max: 1 });
try {
  const filtro = ate === undefined ? '' : `WHERE criado_em < ($2::date + 1)`;
  const params: unknown[] = ate === undefined ? [limite] : [limite, ate];
  const { rows } = await pool.query<{
    mensagem: string;
    rota: string | null;
    origem: string;
    n: string;
    ultimo: Date;
  }>(
    `SELECT mensagem, rota, origem, count(*) AS n, max(ocorrido_em) AS ultimo
       FROM erro_cliente ${filtro}
      GROUP BY mensagem, rota, origem
      ORDER BY count(*) DESC, max(ocorrido_em) DESC
      LIMIT $1`,
    params,
  );
  if (rows.length === 0) console.log('Nenhum relato de falha no período.');
  for (const r of rows) {
    console.log(
      `${r.n.padStart(5)}×  [${r.origem}] ${r.rota ?? '-'}  ${r.mensagem}  (último: ${r.ultimo.toISOString()})`,
    );
  }
  if (argumentos.includes('--limpar')) {
    const apagados = await pool.query(
      `DELETE FROM erro_cliente ${ate === undefined ? '' : `WHERE criado_em < ($1::date + 1)`}`,
      ate === undefined ? [] : [ate],
    );
    console.log(`Removidos: ${apagados.rowCount ?? 0}`);
  }
} finally {
  await pool.end();
}
