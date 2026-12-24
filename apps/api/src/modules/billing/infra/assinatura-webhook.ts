import { createHmac, timingSafeEqual } from 'node:crypto';

/** Formato dos ids do gateway. O id vai para uma URL nossa: nada de barra, ponto ou espaço (RN-COB-04). */
export const ID_DO_RECURSO = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * RN-COB-04: confere o `x-signature` (`ts=…,v1=…`) do aviso. O HMAC cobre o id do recurso, o id da requisição e a
 * hora, e não o corpo: por isso o corpo nunca é usado. Comparação em tempo constante.
 */
export function assinaturaValida(d: {
  segredo: string;
  assinatura: string | undefined;
  requisicaoId: string | undefined;
  recursoId: string;
}): boolean {
  if (!d.assinatura || !d.requisicaoId) return false;
  const partes = new Map(
    d.assinatura.split(',').map((p) => {
      const [chave = '', ...resto] = p.split('=');
      return [chave.trim(), resto.join('=').trim()] as const;
    }),
  );
  const ts = partes.get('ts') ?? '';
  const v1 = partes.get('v1') ?? '';
  if (!/^\d{1,16}$/.test(ts) || !/^[0-9a-f]{64}$/i.test(v1)) return false;
  const manifesto = `id:${d.recursoId.toLowerCase()};request-id:${d.requisicaoId};ts:${ts};`;
  const esperado = createHmac('sha256', d.segredo).update(manifesto).digest();
  return timingSafeEqual(esperado, Buffer.from(v1, 'hex'));
}
