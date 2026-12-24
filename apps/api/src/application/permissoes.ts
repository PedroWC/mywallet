import { ErroDeNegocio, falha, ok, type Result } from '../shared-kernel';
import { exigirAutenticado } from './autorizacao';
import type { ContextoExecucao, Papel } from './contexto';

export type Permissao =
  | 'CONTAS_VER'
  | 'CONTAS_ATENDER'
  | 'COBRANCAS_VER'
  | 'PAGAMENTO_REGISTRAR'
  | 'METRICAS_VER'
  | 'SISTEMA';

/**
 * RN-PAP-01 (ADR-21, D-14): o que cada papel faz na administração. Nenhuma permissão dá acesso a dado financeiro de
 * outra pessoa (D-04). `SISTEMA` cobre tudo o que não tem permissão própria e é só do ADMIN.
 */
export const PERMISSOES: Readonly<Record<Papel, readonly Permissao[]>> = {
  ADMIN: ['CONTAS_VER', 'CONTAS_ATENDER', 'COBRANCAS_VER', 'PAGAMENTO_REGISTRAR', 'METRICAS_VER', 'SISTEMA'],
  SUPORTE: ['CONTAS_VER', 'CONTAS_ATENDER', 'COBRANCAS_VER'],
  FINANCEIRO: ['CONTAS_VER', 'COBRANCAS_VER', 'PAGAMENTO_REGISTRAR', 'METRICAS_VER'],
  USER: [],
};

export const acessoNegado = () => new ErroDeNegocio('PROIBIDO', 'ACESSO_NEGADO', 'Acesso negado.');

export function exigirPermissao(ctx: ContextoExecucao, permissao: Permissao): Result<void> {
  const autenticado = exigirAutenticado(ctx);
  if (!autenticado.ok) return autenticado;
  return ctx.papel !== null && PERMISSOES[ctx.papel].includes(permissao)
    ? ok(undefined)
    : falha(acessoNegado());
}
