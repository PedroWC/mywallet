import { ACOES_DE_CONTA } from '../../../application/auditoria';
import type { Conexao } from '../../../infra/postgres/conexao';
import { consultar } from '../../../infra/postgres/linhas';
import type { ConsultaAuditoria, RegistroAuditoria } from '../domain/repositorios';

type Linha = {
  id: number;
  criado_em: Date;
  acao: string;
  ator_id: number | null;
  ator_nome: string | null;
  alvo_id: number | null;
  alvo_nome: string | null;
  ip: string | null;
  detalhe: string | null;
};

// RN-USR-08: o admin só vê ações de conta/segurança; um parâmetro por ação (nada interpolado).
const FILTRO_ACOES = `acao IN (${ACOES_DE_CONTA.map((_, i) => `$${i + 1}`).join(', ')})`;

/** `null` = evento sem ator/alvo; `nome: ''` = o usuário não existe mais (conta excluída). */
function referencia(id: number | null, nome: string | null): { id: number; nome: string } | null {
  return id === null ? null : { id, nome: nome ?? '' };
}

export class AuditoriaConsultaPostgres implements ConsultaAuditoria {
  constructor(private readonly cx: Conexao) {}

  async listar(p: {
    pagina: number;
    tamanho: number;
  }): Promise<{ itens: RegistroAuditoria[]; total: number }> {
    const acoes = [...ACOES_DE_CONTA];
    const [total] = await consultar<{ n: number }>(
      this.cx,
      `SELECT COUNT(*) AS n FROM auditoria WHERE ${FILTRO_ACOES}`,
      acoes,
    );
    const r = await consultar<Linha>(
      this.cx,
      `SELECT a.id, a.criado_em, a.acao, a.ator_id, ator.nome AS ator_nome,
              a.alvo_id, alvo.nome AS alvo_nome, a.ip, a.detalhe
       FROM auditoria a
       LEFT JOIN usuario ator ON ator.id = a.ator_id
       LEFT JOIN usuario alvo ON alvo.id = a.alvo_id
       WHERE a.${FILTRO_ACOES}
       ORDER BY a.criado_em DESC, a.id DESC
       LIMIT $${acoes.length + 1} OFFSET $${acoes.length + 2}`,
      [...acoes, p.tamanho, (p.pagina - 1) * p.tamanho],
    );
    const itens = r.map(
      (l): RegistroAuditoria => ({
        id: l.id,
        criadoEm: l.criado_em,
        acao: l.acao,
        ator: referencia(l.ator_id, l.ator_nome),
        alvo: referencia(l.alvo_id, l.alvo_nome),
        ip: l.ip,
        detalhe: l.detalhe === null ? null : (JSON.parse(l.detalhe) as Record<string, unknown>),
      }),
    );
    return { itens, total: total?.n ?? 0 };
  }
}
