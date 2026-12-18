import { carregarAmbiente } from '../../config/ambiente';
import { relogioDoSistema } from '../../shared-kernel';
import { expurgarTudo } from './expurgo';
import { criarPool } from './pool';

const ROTULOS: Record<string, string> = {
  idempotencia: 'Chaves de idempotência',
  refresh_token: 'Refresh tokens',
  reset_senha_token: 'Redefinições de senha',
  convite: 'Convites não aceitos',
  auditoria: 'Auditoria de falha de login',
  erro_cliente: 'Relatos de falha do navegador',
};

const ambiente = carregarAmbiente(process.env);
const pool = criarPool(ambiente.DATABASE_URL, { max: 1 });
try {
  const cx = await pool.connect();
  try {
    const { removidas, falhas } = await expurgarTudo(cx, relogioDoSistema(ambiente.TZ).agora(), {
      info: () => {},
      warn: (o, m) => console.error(m, o),
    });
    for (const [tabela, n] of Object.entries(removidas))
      console.log(`${ROTULOS[tabela] ?? tabela} removidos: ${n}`);
    if (falhas.length > 0) process.exitCode = 1;
  } finally {
    cx.release();
  }
} finally {
  await pool.end();
}
