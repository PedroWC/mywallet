import type { MiddlewareHandler } from 'hono';
import { matchedRoutes } from 'hono/route';
import { exigirPermissao, type Permissao } from '../../../application/permissoes';
import type { VariaveisApp } from '../../../infra/http/app';
import { responderProblema } from '../../../infra/http/problema';
import { contextoDaRequisicao } from './contexto-http';

/**
 * RN-PAP-01: só estas rotas abrem para quem não é ADMIN. Rota administrativa fora da lista exige `SISTEMA`, então
 * esquecer de declarar fecha, nunca abre. O caso de uso confere a mesma permissão de novo.
 */
const PERMISSAO_DA_ROTA: Readonly<Record<string, Permissao>> = {
  'GET /admin/usuarios': 'CONTAS_VER',
  'POST /admin/usuarios/:id/bloquear': 'CONTAS_ATENDER',
  'POST /admin/usuarios/:id/desbloquear': 'CONTAS_ATENDER',
  'POST /admin/usuarios/:id/link-redefinicao': 'CONTAS_ATENDER',
  'GET /admin/cobrancas': 'COBRANCAS_VER',
  'POST /admin/usuarios/:id/pagamentos': 'PAGAMENTO_REGISTRAR',
  'GET /admin/metricas': 'METRICAS_VER',
};

/** Vem depois de `autenticar`: usa o papel lido do banco nesta requisição (RN-PAP-05). */
export const exigirPermissaoDaRota: MiddlewareHandler<{ Variables: VariaveisApp }> = async (c, next) => {
  const rota = matchedRoutes(c).find((r) => r.method !== 'ALL' && !r.path.endsWith('/*'));
  const chave = rota ? `${rota.method} ${rota.path.replace(/^\/api\/v1/, '')}` : '';
  const permitido = exigirPermissao(contextoDaRequisicao(c), PERMISSAO_DA_ROTA[chave] ?? 'SISTEMA');
  if (!permitido.ok) return responderProblema(c, permitido.erro);
  await next();
};
