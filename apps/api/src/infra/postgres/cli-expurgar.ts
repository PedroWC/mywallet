import { carregarAmbiente } from '../../config/ambiente';
import { relogioDoSistema } from '../../shared-kernel';
import { expurgarIdempotencia } from './expurgo';
import { criarPool } from './pool';

const ambiente = carregarAmbiente(process.env);
const pool = criarPool(ambiente.DATABASE_URL, { max: 1 });
try {
  const cx = await pool.connect();
  try {
    console.log(
      `Chaves de idempotência removidas: ${await expurgarIdempotencia(cx, relogioDoSistema(ambiente.TZ).agora())}`,
    );
  } finally {
    cx.release();
  }
} finally {
  await pool.end();
}
