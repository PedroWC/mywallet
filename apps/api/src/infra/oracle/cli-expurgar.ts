import { carregarAmbiente } from '../../config/ambiente';
import { relogioDoSistema } from '../../shared-kernel';
import { expurgarIdempotencia } from './expurgo';
import { criarPool } from './pool';

const ambiente = carregarAmbiente(process.env);
const pool = await criarPool(ambiente.DATABASE_URL, { min: 1, max: 1 });
try {
  const cx = await pool.getConnection();
  try {
    console.log(
      `Chaves de idempotência removidas: ${await expurgarIdempotencia(cx, relogioDoSistema(ambiente.TZ).agora())}`,
    );
  } finally {
    await cx.close();
  }
} finally {
  await pool.close(0);
}
