import { carregarAmbiente } from './config/ambiente';
import { criarApp } from './infra/http/app';
import { criarLogger } from './infra/logger';
import { criarMailSender } from './infra/mail/criar-mail-sender';
import { criarPool } from './infra/oracle/pool';
import { criarModuloIdentity } from './modules/identity/composicao';
import { OnboardingOracle } from './modules/registry/infra/onboarding-oracle';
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
const identity = criarModuloIdentity({
  pool,
  ambiente,
  relogio,
  mail: criarMailSender(ambiente),
  onboarding: new OnboardingOracle(),
  logger,
});
const app = criarApp({ logger, prontidao, relogio, montarRotasV1: identity.montarRotas });
const servidor = Bun.serve({ port: ambiente.PORT, fetch: app.fetch });
logger.info({ port: servidor.port }, 'api no ar');

let encerrando = false;

async function encerrar(sinal: string): Promise<void> {
  if (encerrando) return;
  encerrando = true;
  logger.info({ sinal }, 'encerrando');
  let codigo = 0;
  try {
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
