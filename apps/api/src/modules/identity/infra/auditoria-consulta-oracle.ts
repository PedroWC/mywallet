import oracledb from 'oracledb';
import { ACOES_DE_CONTA } from '../../../application/auditoria';
import type { Conexao } from '../../../infra/oracle/conexao';
import type { ConsultaAuditoria, RegistroAuditoria } from '../domain/repositorios';

type Linha = {
  ID: number;
  CRIADO_EM: Date;
  ACAO: string;
  ATOR_ID: number | null;
  ATOR_NOME: string | null;
  ALVO_ID: number | null;
  ALVO_NOME: string | null;
  IP: string | null;
  DETALHE: string | null;
};

// RN-USR-08: o admin só vê ações de conta/segurança; uma bind por ação (nada interpolado).
const NOMES_BIND = ACOES_DE_CONTA.map((_, i) => `a${i}`);
const FILTRO_ACOES = `acao IN (${NOMES_BIND.map((n) => `:${n}`).join(', ')})`;
const bindsDasAcoes = (): Record<string, string> =>
  Object.fromEntries(ACOES_DE_CONTA.map((acao, i) => [NOMES_BIND[i] as string, acao]));

/** Sem nome, o usuário não existe mais (conta excluída): a referência some da listagem. */
function referencia(id: number | null, nome: string | null): { id: number; nome: string } | null {
  return id === null || nome === null ? null : { id, nome };
}

export class AuditoriaConsultaOracle implements ConsultaAuditoria {
  constructor(private readonly cx: Conexao) {}

  async listar(p: {
    pagina: number;
    tamanho: number;
  }): Promise<{ itens: RegistroAuditoria[]; total: number }> {
    const total = await this.cx.execute<{ N: number }>(
      `SELECT COUNT(*) AS n FROM auditoria WHERE ${FILTRO_ACOES}`,
      bindsDasAcoes(),
    );
    const r = await this.cx.execute<Linha>(
      `SELECT a.id, a.criado_em, a.acao, a.ator_id, ator.nome AS ator_nome,
              a.alvo_id, alvo.nome AS alvo_nome, a.ip, a.detalhe
       FROM auditoria a
       LEFT JOIN usuario ator ON ator.id = a.ator_id
       LEFT JOIN usuario alvo ON alvo.id = a.alvo_id
       WHERE a.${FILTRO_ACOES}
       ORDER BY a.criado_em DESC, a.id DESC
       OFFSET :inicio ROWS FETCH NEXT :tamanho ROWS ONLY`,
      { ...bindsDasAcoes(), inicio: (p.pagina - 1) * p.tamanho, tamanho: p.tamanho },
      { fetchInfo: { DETALHE: { type: oracledb.STRING } } },
    );
    const itens = (r.rows ?? []).map(
      (l): RegistroAuditoria => ({
        id: l.ID,
        criadoEm: l.CRIADO_EM,
        acao: l.ACAO,
        ator: referencia(l.ATOR_ID, l.ATOR_NOME),
        alvo: referencia(l.ALVO_ID, l.ALVO_NOME),
        ip: l.IP,
        detalhe: l.DETALHE === null ? null : (JSON.parse(l.DETALHE) as Record<string, unknown>),
      }),
    );
    return { itens, total: total.rows?.[0]?.N ?? 0 };
  }
}
