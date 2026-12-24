import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar, executar } from '../../../infra/postgres/linhas';
import type {
  AvisoAEnviar,
  EventoRecebido,
  RepositorioAvisosDeCobranca,
  RepositorioFilaDoGateway,
  TarefaDoGateway,
  TipoDeTarefa,
} from '../domain/repositorios';

/** Reserva maior que o pior caso de um processamento (algumas consultas de até 10 s cada). */
const RESERVA_MS = 2 * 60_000;
const ESPERA_INICIAL_MS = 60_000;
const ESPERA_MAXIMA_MS = 6 * 60 * 60_000;

/** 1, 2, 4… minutos, até 6 h (CA-W06). */
export function esperaAteTentar(tentativas: number): number {
  return Math.min(ESPERA_INICIAL_MS * 2 ** Math.max(0, tentativas - 1), ESPERA_MAXIMA_MS);
}

const depois = (agora: Date, ms: number) => new Date(agora.getTime() + ms);

export class FilaDoGatewayPostgres implements RepositorioFilaDoGateway {
  constructor(private readonly cx: Conexao) {}

  async receber(d: { tipo: string; recursoId: string; requisicaoId: string }, agora: Date): Promise<void> {
    await executar(
      this.cx,
      // O mesmo aviso repetido traz o mesmo id de requisição (ele entra na assinatura): não vira linha nova (CA-W09).
      `INSERT INTO evento_gateway (tipo, recurso_id, requisicao_id, criado_em, proxima_em)
       SELECT $1::varchar, $2::varchar, $3::varchar, $4::timestamptz, $4::timestamptz
        WHERE NOT EXISTS (
          SELECT 1 FROM evento_gateway
           WHERE tipo = $1::varchar AND recurso_id = $2::varchar AND requisicao_id = $3::varchar)
       ON CONFLICT (tipo, recurso_id) WHERE status <> 'PROCESSADO'
       DO UPDATE SET avisos = evento_gateway.avisos + 1, requisicao_id = EXCLUDED.requisicao_id`,
      [d.tipo, d.recursoId, d.requisicaoId, agora],
    );
  }

  async reservarEvento(agora: Date): Promise<EventoRecebido | null> {
    const [l] = await consultar<{
      id: number;
      tipo: string;
      recurso_id: string;
      avisos: number;
      tentativas: number;
    }>(
      this.cx,
      `UPDATE evento_gateway SET proxima_em = $2, tentativas = tentativas + 1
        WHERE id = (SELECT id FROM evento_gateway WHERE status <> 'PROCESSADO' AND proxima_em <= $1
                     ORDER BY proxima_em, id LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id, tipo, recurso_id, avisos, tentativas`,
      [agora, depois(agora, RESERVA_MS)],
    );
    return l
      ? { id: l.id, tipo: l.tipo, recursoId: l.recurso_id, avisos: l.avisos, tentativas: l.tentativas }
      : null;
  }

  async concluirEvento(e: EventoRecebido, erro: string | null, agora: Date): Promise<void> {
    await executar(
      this.cx,
      `UPDATE evento_gateway
          SET status = CASE WHEN avisos = $2 THEN 'PROCESSADO' ELSE 'RECEBIDO' END,
              proxima_em = $3, erro = $4
        WHERE id = $1`,
      [e.id, e.avisos, agora, erro],
    );
  }

  async adiarEvento(e: EventoRecebido, erro: string, agora: Date): Promise<void> {
    await executar(
      this.cx,
      "UPDATE evento_gateway SET status = 'FALHOU', proxima_em = $2, erro = $3 WHERE id = $1",
      [e.id, depois(agora, esperaAteTentar(e.tentativas)), erro],
    );
  }

  async enfileirar(tipo: TipoDeTarefa, alvo: string, agora: Date): Promise<void> {
    await executar(
      this.cx,
      `INSERT INTO tarefa_gateway (tipo, alvo, chave_idempotencia, criado_em, proxima_em)
       VALUES ($1, $2, $3, $4, $4) ON CONFLICT (tipo, alvo) DO NOTHING`,
      [tipo, alvo, crypto.randomUUID(), agora],
    );
  }

  async temTarefa(tipo: TipoDeTarefa, alvo: string): Promise<boolean> {
    const r = await consultar(this.cx, 'SELECT 1 FROM tarefa_gateway WHERE tipo = $1 AND alvo = $2', [
      tipo,
      alvo,
    ]);
    return r.length > 0;
  }

  async reservarTarefa(agora: Date): Promise<TarefaDoGateway | null> {
    const [l] = await consultar<{
      id: number;
      tipo: TipoDeTarefa;
      alvo: string;
      chave_idempotencia: string;
      tentativas: number;
    }>(
      this.cx,
      `UPDATE tarefa_gateway SET proxima_em = $2, tentativas = tentativas + 1
        WHERE id = (SELECT id FROM tarefa_gateway WHERE concluida_em IS NULL AND proxima_em <= $1
                     ORDER BY proxima_em, id LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING id, tipo, alvo, chave_idempotencia, tentativas`,
      [agora, depois(agora, RESERVA_MS)],
    );
    return l
      ? { id: l.id, tipo: l.tipo, alvo: l.alvo, chave: l.chave_idempotencia, tentativas: l.tentativas }
      : null;
  }

  async concluirTarefa(id: number, agora: Date): Promise<void> {
    await executar(this.cx, 'UPDATE tarefa_gateway SET concluida_em = $2, erro = NULL WHERE id = $1', [
      id,
      agora,
    ]);
  }

  async adiarTarefa(t: TarefaDoGateway, erro: string, agora: Date): Promise<void> {
    await executar(this.cx, 'UPDATE tarefa_gateway SET proxima_em = $2, erro = $3 WHERE id = $1', [
      t.id,
      depois(agora, esperaAteTentar(t.tentativas)),
      erro,
    ]);
  }
}

export class AvisosDeCobrancaPostgres implements RepositorioAvisosDeCobranca {
  constructor(private readonly cx: Conexao) {}

  async registrar(a: AvisoAEnviar, agora: Date): Promise<void> {
    await executar(
      this.cx,
      `INSERT INTO aviso_cobranca (usuario_id, tipo, referente_a, criado_em) VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING`,
      [a.usuarioId, a.tipo, a.referenteA, agora],
    );
  }

  async retirar(limite: number, agora: Date): Promise<AvisoAEnviar[]> {
    const linhas = await consultar<{ usuario_id: number; tipo: string; referente_a: string }>(
      this.cx,
      // Aviso com mais de 3 dias na fila (e-mail fora do ar) já não diz a verdade: não sai.
      `UPDATE aviso_cobranca a SET enviado_em = $2
         FROM (SELECT usuario_id, tipo, referente_a FROM aviso_cobranca
                WHERE enviado_em IS NULL AND criado_em > $2::timestamptz - interval '3 days'
                ORDER BY criado_em LIMIT $1 FOR UPDATE SKIP LOCKED) f
        WHERE a.usuario_id = f.usuario_id AND a.tipo = f.tipo AND a.referente_a = f.referente_a
        RETURNING a.usuario_id, a.tipo, a.referente_a::text AS referente_a`,
      [limite, agora],
    );
    return linhas.map((l) => ({ usuarioId: l.usuario_id, tipo: l.tipo, referenteA: l.referente_a }));
  }
}
