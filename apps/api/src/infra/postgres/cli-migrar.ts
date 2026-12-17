import { join } from 'node:path';
import { carregarAmbiente } from '../../config/ambiente';
import { aplicarMigracoes } from './migrador';
import { criarPool } from './pool';

const ambiente = carregarAmbiente(process.env);
const pool = criarPool(ambiente.DATABASE_URL, { max: 1, statementTimeoutMs: 0 });
try {
  const { aplicadas } = await aplicarMigracoes(pool, join(import.meta.dir, '../../../../../db/migrations'));
  console.log(`Migrações aplicadas: [${aplicadas.join(', ')}]`);
} finally {
  await pool.end();
}
