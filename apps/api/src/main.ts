import { criarModulos } from './composicao';
import { carregarAmbiente } from './config/ambiente';
import { criarApp } from './infra/http/app';
import { criarLogger } from './infra/logger';
import { criarMailSender } from './infra/mail/criar-mail-sender';
import { MailSenderComRegistro } from './infra/mail/mail-com-registro';
import { RegistroDeEnviosPostgres } from './infra/mail/registro-de-envios-postgres';
import { agendarExpurgo } from './infra/postgres/expurgo';
import { criarPool } from './infra/postgres/pool';
import { instalarTratadoresDeProcesso } from './infra/processo';
import { relogioDoSistema } from './shared-kernel';

const ambiente = carregarAmbiente(process.env);
const logger = criarLogger(ambiente.LOG_LEVEL);
const pool = criarPool(ambiente.DATABASE_URL, { logger, consultaLentaMs: ambiente.CONSULTA_LENTA_MS });

async function prontidao(): Promise<boolean> {
  await pool.query('SELECT 1');
  return true;
}

const relogio = relogioDoSistema(ambiente.TZ);
// E1: cada envio grava o desfecho em `envio_email`; falha final vira alerta no painel do admin.
const mail = new MailSenderComRegistro(criarMailSender(ambiente), new RegistroDeEnviosPostgres(pool), {
  aoFalharRegistro: (err) => logger.warn({ err }, 'falha ao registrar o desfecho do envio de e-mail'),
});
if (!mail.disponivel) {
  logger.warn('e-mail não configurado (SMTP_HOST ausente): convites e redefinições dependem do link manual');
}
const modulos = criarModulos({
  pool,
  ambiente,
  relogio,
  mail,
  logger,
});
const app = criarApp({ logger, prontidao, relogio, montarRotasV1: modulos.montarRotasV1 });
// idleTimeout (s): a importação da fatura extrai o PDF antes de responder (padrão do Bun: 10 s).
// Coerente com o nginx (proxy_read_timeout 125 s) e com o teto da extração (20 s + 10 s na fila).
const servidor = Bun.serve({ port: ambiente.PORT, fetch: app.fetch, idleTimeout: 120 });
logger.info({ port: servidor.port }, 'api no ar');

// Manutenção diária da idempotência; em NODE_ENV=test (e2e) só roda se alguém chamar explicitamente.
const expurgo = ambiente.NODE_ENV === 'test' ? { parar() {} } : agendarExpurgo({ pool, relogio, logger });

// T2-O7: fila do gateway, avisos e conferência; no e2e só rodam se alguém pedir.
const cobranca = ambiente.NODE_ENV === 'test' ? { parar() {} } : modulos.cobranca.agendar();

// RN-LEM: lembretes de vencimento, de hora em hora.
const lembretes = ambiente.NODE_ENV === 'test' ? { parar() {} } : modulos.lembretes.agendar();

let encerrando = false;

async function encerrar(sinal: string, codigoDeSaida = 0): Promise<void> {
  if (encerrando) return;
  encerrando = true;
  logger.info({ sinal }, 'encerrando');
  let codigo = codigoDeSaida;
  try {
    expurgo.parar();
    cobranca.parar();
    lembretes.parar();
    await servidor.stop();
    await pool.end();
  } catch (erro) {
    logger.error({ err: erro }, 'falha ao encerrar');
    codigo = 1;
  }
  process.exit(codigo);
}

process.on('SIGTERM', () => void encerrar('SIGTERM'));
process.on('SIGINT', () => void encerrar('SIGINT'));
instalarTratadoresDeProcesso({ processo: process, logger, encerrar });
