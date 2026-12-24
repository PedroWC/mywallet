import type { Context } from 'hono';
import { redeDoIp } from '../../shared-kernel';

/** IP do cliente resolvido pelo nginx (set_real_ip_from); só confiamos em X-Real-IP. */
export function ipDoCliente(c: Context): string | null {
  const valor = c.req.header('X-Real-IP')?.trim();
  return valor ? valor : null;
}

/**
 * Fábrica da chave de limite de taxa por IP (`<prefixo>:<ip>`; em IPv6, o bloco /64). Sem X-Real-IP (proxy mal configurado)
 * todos dividem o balde `sem-ip`: falha fechada; avisa uma vez por fábrica.
 */
export function criarChaveDoIp(logger: { warn(mensagem: string): void }) {
  let avisouSemIp = false;
  return (prefixo: string) => (c: Context) => {
    const ip = ipDoCliente(c);
    if (ip === null && !avisouSemIp) {
      avisouSemIp = true;
      logger.warn('requisicao sem X-Real-IP; limites por IP usam o balde compartilhado sem-ip');
    }
    return `${prefixo}:${ip === null ? 'sem-ip' : redeDoIp(ip)}`;
  };
}
