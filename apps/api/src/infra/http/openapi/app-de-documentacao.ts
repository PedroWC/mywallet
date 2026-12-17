import { criarModulos } from '../../../composicao';
import { carregarAmbiente } from '../../../config/ambiente';
import { relogioDoSistema } from '../../../shared-kernel';
import { criarLogger } from '../../logger';
import { MailSenderNulo } from '../../mail/mail-nulo';
import type { Pool } from '../../postgres/pool';
import { criarApp } from '../app';

/**
 * Monta o app completo só para ler as rotas registradas (nada é executado): o pool é um objeto
 * vazio porque os módulos só o usam quando uma requisição chega. Serve ao gerador do OpenAPI.
 */
export function montarAppDeDocumentacao() {
  const ambiente = carregarAmbiente({
    DATABASE_URL: 'postgres://documentacao:documentacao@localhost:5432/extrato',
    JWT_SECRET: 'segredo-so-para-gerar-a-documentacao-0000',
    APP_URL: 'http://localhost:8080',
    TZ: 'America/Campo_Grande',
    NODE_ENV: 'test',
  });
  const logger = criarLogger('silent');
  const relogio = relogioDoSistema(ambiente.TZ);
  const modulos = criarModulos({ pool: {} as Pool, ambiente, relogio, mail: new MailSenderNulo(), logger });
  return criarApp({ logger, prontidao: async () => true, relogio, montarRotasV1: modulos.montarRotasV1 });
}
