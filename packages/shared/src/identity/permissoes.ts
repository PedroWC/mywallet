import type { Papel } from './dtos';

export type Permissao =
  | 'CONTAS_VER'
  | 'CONTAS_ATENDER'
  | 'COBRANCAS_VER'
  | 'PAGAMENTO_REGISTRAR'
  | 'METRICAS_VER'
  | 'SISTEMA';

/**
 * RN-PAP-01 (ADR-21, D-14): o que cada papel faz na administração. Nenhuma permissão dá acesso a dado financeiro de
 * outra pessoa (D-04). `SISTEMA` cobre tudo o que não tem permissão própria e é só do ADMIN. Quem decide é a API; a
 * interface usa a mesma tabela só para não oferecer o que seria recusado.
 */
export const PERMISSOES: Readonly<Record<Papel, readonly Permissao[]>> = {
  ADMIN: ['CONTAS_VER', 'CONTAS_ATENDER', 'COBRANCAS_VER', 'PAGAMENTO_REGISTRAR', 'METRICAS_VER', 'SISTEMA'],
  SUPORTE: ['CONTAS_VER', 'CONTAS_ATENDER', 'COBRANCAS_VER'],
  FINANCEIRO: ['CONTAS_VER', 'COBRANCAS_VER', 'PAGAMENTO_REGISTRAR', 'METRICAS_VER'],
  USER: [],
};
