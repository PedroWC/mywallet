/**
 * Proteções do `test:e2e` quando o banco vem de `POSTGRES_TEST_URL` (o script cria um ADMIN nele).
 * Só aceita host local, salvo opt-in explícito com `E2E_PERMITIR_BANCO_EXTERNO=1`.
 */
const HOSTS_LOCAIS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

/** Host de uma URL `postgres://usuario:senha@host:porta/banco`; `null` se malformada. */
export function hostDaUrlPostgres(url: string): string | null {
  const m = /^postgres(?:ql)?:\/\/[^@/]*@(\[[^\]]+\]|[^:/]+)(?::\d+)?\/.+$/.exec(url);
  return m?.[1]?.toLowerCase() ?? null;
}

/** Mensagem de recusa, ou `null` quando o banco pode ser usado pelo e2e. Não ecoa a URL (tem senha). */
export function validarBancoDeE2e(url: string, env: Record<string, string | undefined>): string | null {
  const host = hostDaUrlPostgres(url);
  if (host === null) return 'POSTGRES_TEST_URL inválida: esperado postgres://usuario:senha@host:porta/banco.';
  if (HOSTS_LOCAIS.has(host) || env.E2E_PERMITIR_BANCO_EXTERNO === '1') return null;
  return `POSTGRES_TEST_URL aponta para um host não local (${host}). O e2e cria um ADMIN no banco; use um PostgreSQL local ou defina E2E_PERMITIR_BANCO_EXTERNO=1.`;
}
