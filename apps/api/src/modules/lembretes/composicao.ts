import type { Logger } from 'pino';
import type { MailSender } from '../../application/mail';
import { agendar, umDeCadaVez } from '../../infra/agendador';
import type { Conexao } from '../../infra/postgres/conexao';
import type { Pool } from '../../infra/postgres/pool';
import { UnitOfWorkPostgres } from '../../infra/postgres/unit-of-work';
import type { Relogio } from '../../shared-kernel';
import { EnviarLembretes } from './application/enviar-lembretes';
import type { LeituraParaLembretes, PortasDeLembrete } from './domain/portas';
import { contasPostgres } from './infra/contas-postgres';
import { registroPostgres } from './infra/registro-postgres';

export type ModuloLembretes = {
  /** Avisa por e-mail o que vence nos próximos dias (RN-LEM). */
  rodar(): Promise<void>;
  /** De hora em hora. Só o processo da API chama. */
  agendar(): { parar(): void };
};

const UM_MINUTO_MS = 60_000;

/** Junta a leitura que vem dos outros módulos com o que é próprio dos lembretes. */
export function portasDeLembrete(leitura: LeituraParaLembretes<Conexao>): PortasDeLembrete<Conexao> {
  return { ...leitura, ...contasPostgres, ...registroPostgres };
}

export function criarModuloLembretes(d: {
  pool: Pool;
  relogio: Relogio;
  mail: MailSender;
  logger: Logger;
  portas: PortasDeLembrete<Conexao>;
  appUrl: string;
}): ModuloLembretes {
  const lembretes = new EnviarLembretes(
    new UnitOfWorkPostgres(d.pool),
    d.portas,
    d.mail,
    d.relogio,
    d.appUrl,
    d.logger,
  );
  const rodar = umDeCadaVez(() => lembretes.rodar());
  return {
    rodar,
    agendar: () =>
      agendar(
        [{ nome: 'lembretes', aCadaMs: 60 * UM_MINUTO_MS, atrasoMs: 3 * UM_MINUTO_MS, rodar }],
        (mensagem, extra) => d.logger.warn(extra, mensagem),
      ),
  };
}
