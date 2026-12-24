import type { ContadorDeTaxa } from '../../application/contador-de-taxa';
import { sha256Hex } from '../sha256';
import type { Pool } from './pool';

/** `login:1.2.3.4` vira `login:<sha256>`: pseudônimo do IP ou do e-mail, não anonimização (LGPD). */
export function chaveOpaca(chave: string): string {
  const corte = chave.indexOf(':');
  return corte < 0 ? sha256Hex(chave) : `${chave.slice(0, corte)}:${sha256Hex(chave.slice(corte + 1))}`;
}

/**
 * E2 (ADR-19): janela fixa em `limite_de_taxa`, comum a todas as instâncias e preservada no deploy. Um upsert
 * atômico por chamada, fora da transação do caso de uso: a requisição recusada também conta.
 */
export class ContadorDeTaxaPostgres implements ContadorDeTaxa {
  constructor(private readonly pool: Pick<Pool, 'query'>) {}

  async somar(chave: string, janelaMs: number, agora: number) {
    const r = await this.pool.query<{ inicio: Date; total: number }>(
      `INSERT INTO limite_de_taxa AS l (chave, inicio, total) VALUES ($1, $2, 1)
       ON CONFLICT (chave) DO UPDATE
          SET inicio = CASE WHEN l.inicio <= $3 THEN EXCLUDED.inicio ELSE l.inicio END,
              total  = CASE WHEN l.inicio <= $3 THEN 1 ELSE l.total + 1 END
       RETURNING inicio, total`,
      [chaveOpaca(chave), new Date(agora), new Date(agora - janelaMs)],
    );
    const [l] = r.rows;
    if (!l) throw new Error('limite_de_taxa sem retorno');
    return { total: l.total, restanteMs: l.inicio.getTime() + janelaMs - agora };
  }
}
