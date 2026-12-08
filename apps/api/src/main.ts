import { carregarAmbiente } from './config/ambiente';
import { criarApp } from './infra/http/app';
import { criarLogger } from './infra/logger';
import { criarPool } from './infra/oracle/pool';

const ambiente = carregarAmbiente(process.env);
const logger = criarLogger(ambiente.LOG_LEVEL);
const pool = await criarPool(ambiente.DATABASE_URL);

async function prontidao(): Promise<boolean> {
  const conexao = await pool.getConnection();
  try {
    await conexao.execute('SELECT 1 FROM dual');
    return true;
  } finally {
    await conexao.close();
  }
}

const app = criarApp({ logger, prontidao });
const servidor = Bun.serve({ port: ambiente.PORT, fetch: app.fetch });
logger.info({ port: servidor.port }, 'api no ar');

process.on('SIGTERM', async () => {
  logger.info('encerrando');
  await servidor.stop();
  await pool.close(10);
  process.exit(0);
});
