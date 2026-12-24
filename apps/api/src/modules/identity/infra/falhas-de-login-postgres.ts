import type { Conexao } from '../../../infra/postgres/conexao';
import { chaveOpaca } from '../../../infra/postgres/contador-de-taxa-postgres';
import { consultar, executar } from '../../../infra/postgres/linhas';
import { atrasoAposFalhas } from '../domain/atraso-de-login';
import type { FalhasDeLogin } from '../domain/portas';

/** Esquece o par depois deste tempo sem falha (o contador recomeça). */
const ESQUECER_APOS_MS = 3_600_000;

/**
 * E2 (ADR-19): falhas de login por par (e-mail, IP) em `limite_de_taxa`, comuns a todas as instâncias e
 * preservadas no deploy. Aqui `inicio` é a última falha e `total`, as falhas seguidas. Roda na conexão da
 * transação do login: sem banco não há login (falha fechada) e nenhuma requisição segura duas conexões.
 */
export class FalhasDeLoginPostgres implements FalhasDeLogin {
  constructor(private readonly cx: Conexao) {}

  private readonly chave = (par: string) => chaveOpaca(`falha-login:${par}`);

  async segundosRestantes(par: string, agora: Date): Promise<number> {
    const [l] = await consultar<{ inicio: Date; total: number }>(
      this.cx,
      'SELECT inicio, total FROM limite_de_taxa WHERE chave = $1',
      [this.chave(par)],
    );
    if (!l) return 0;
    const restanteMs = l.inicio.getTime() + atrasoAposFalhas(l.total) * 1000 - agora.getTime();
    return restanteMs > 0 ? Math.ceil(restanteMs / 1000) : 0;
  }

  async registrarFalha(par: string, agora: Date): Promise<void> {
    await executar(
      this.cx,
      `INSERT INTO limite_de_taxa AS l (chave, inicio, total) VALUES ($1, $2, 1)
       ON CONFLICT (chave) DO UPDATE
          SET inicio = EXCLUDED.inicio,
              total  = CASE WHEN l.inicio <= $3 THEN 1 ELSE l.total + 1 END`,
      [this.chave(par), agora, new Date(agora.getTime() - ESQUECER_APOS_MS)],
    );
  }

  async zerar(par: string): Promise<void> {
    await executar(this.cx, 'DELETE FROM limite_de_taxa WHERE chave = $1', [this.chave(par)]);
  }
}
