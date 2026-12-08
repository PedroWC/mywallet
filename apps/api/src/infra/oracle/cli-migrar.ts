import { join } from 'node:path';
import { carregarAmbiente } from '../../config/ambiente';
import { aplicarMigracoes } from './migrador';
import { criarPool } from './pool';

const ambiente = carregarAmbiente(process.env);
const pool = await criarPool(ambiente.DATABASE_URL, { min: 1, max: 1 });
try {
  const { aplicadas } = await aplicarMigracoes(pool, join(import.meta.dir, '../../../../../db/migrations'));
  console.log(`Migrações aplicadas: [${aplicadas.join(', ')}]`);
} finally {
  await pool.close(0);
}
