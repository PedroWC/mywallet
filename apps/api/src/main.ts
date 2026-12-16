import { criarModulos } from './composicao';
import { carregarAmbiente } from './config/ambiente';
import { criarApp } from './infra/http/app';
import { criarLogger } from './infra/logger';
import { criarMailSender } from './infra/mail/criar-mail-sender';
import { agendarExpurgo } from './infra/oracle/expurgo';
import { criarPool } from './infra/oracle/pool';
import { relogioDoSistema } from './shared-kernel';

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

const relogio = relogioDoSistema(ambiente.TZ);
const modulos = criarModulos({
  pool,
  ambiente,
  relogio,
  mail: criarMailSender(ambiente),
  logger,
});
const app = criarApp({ logger, prontidao, relogio, montarRotasV1: modulos.montarRotasV1 });
// idleTimeout (s): a importação da fatura extrai o PDF antes de responder (padrão do Bun: 10 s).
// Coerente com o nginx (proxy_read_timeout 125 s) e com o teto da extração (20 s + 10 s na fila).
const servidor = Bun.serve({
  port: ambiente.PORT,
  ...(ambiente.HOST ? { hostname: ambiente.HOST } : {}),
  fetch: app.fetch,
  idleTimeout: 120,
});
logger.info({ port: servidor.port }, 'api no ar');

// Manutenção diária da idempotência; em NODE_ENV=test (e2e) só roda se alguém chamar explicitamente.
const expurgo = ambiente.NODE_ENV === 'test' ? { parar() {} } : agendarExpurgo({ pool, relogio, logger });

let encerrando = false;

async function encerrar(sinal: string): Promise<void> {
  if (encerrando) return;
  encerrando = true;
  logger.info({ sinal }, 'encerrando');
  let codigo = 0;
  try {
    expurgo.parar();
    await servidor.stop();
    await pool.close(10);
  } catch (erro) {
    logger.error({ err: erro }, 'falha ao encerrar');
    codigo = 1;
  }
  process.exit(codigo);
}

process.on('SIGTERM', () => void encerrar('SIGTERM'));
process.on('SIGINT', () => void encerrar('SIGINT'));
