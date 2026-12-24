import type { Logger } from 'pino';
import type { ContadorDeTaxa } from '../../application/contador-de-taxa';
import type { RotasV1 } from '../../infra/http/app';
import { criarChaveDoIp } from '../../infra/http/ip';
import { limitarTaxa } from '../../infra/http/limite-de-taxa';
import type { Pool } from '../../infra/postgres/pool';
import { RegistrarErroCliente } from './application/registrar-erro-cliente';
import { rotasTelemetria } from './http/rotas';
import { ErroClienteRepositorioPostgres } from './infra/erro-cliente-repositorio-postgres';

const QUINZE_MIN_MS = 15 * 60_000;
/** Reportes por IP em 15 min: defesa de quem usar o endpoint público para encher a tabela (M-14). */
export const LIMITE_REPORTES_POR_IP = 30;

export type ModuloTelemetria = { montarRotas(v1: RotasV1): void };

export function criarModuloTelemetria(d: {
  pool: Pick<Pool, 'query'>;
  logger: Logger;
  contador: ContadorDeTaxa;
}): ModuloTelemetria {
  const chaveDoIp = criarChaveDoIp(d.logger);
  const registrar = new RegistrarErroCliente(new ErroClienteRepositorioPostgres(d.pool));
  const limite = limitarTaxa({
    contador: d.contador,
    janelaMs: QUINZE_MIN_MS,
    maximo: LIMITE_REPORTES_POR_IP,
    chave: chaveDoIp('err'),
  });
  return {
    montarRotas(v1) {
      rotasTelemetria(v1, { limite, registrar });
    },
  };
}
