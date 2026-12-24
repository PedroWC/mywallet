import type { ModoCadastroDto } from '@extrato/shared';
import type { AppHono } from '../../src/infra/http/app';
import type { Pool } from '../../src/infra/postgres/pool';
import { executar } from './postgres';

/** Volta o banco compartilhado ao estado de fábrica: modo fechado e FUNDADOR como plano padrão. */
export async function restaurarCadastro(pool: Pool): Promise<void> {
  await definirModo(pool, 'FECHADO');
  await definirPlanoPadrao(pool, 'FUNDADOR');
}

export async function definirModo(
  pool: Pool,
  modo: ModoCadastroDto,
  limite: number | null = null,
): Promise<void> {
  await executar(pool, 'UPDATE configuracao_cadastro SET modo = :m, limite_usuarios = :l::integer', {
    m: modo,
    l: limite,
  });
}

/** GRATUITO tem limites; FUNDADOR não tem, e com ele o cadastro não abre (D-12). */
export async function definirPlanoPadrao(pool: Pool, codigo: 'FUNDADOR' | 'GRATUITO'): Promise<void> {
  await executar(pool, 'UPDATE plano SET padrao = false WHERE padrao', {});
  await executar(pool, 'UPDATE plano SET padrao = true WHERE codigo = :c', { c: codigo });
}

export type Resposta = { status: number; corpo: Record<string, unknown>; retryAfter: string | null };

let ultimoIp = 0;
/** Pede com um IP novo a cada chamada (o limite por IP só entra no teste que o mede). */
export async function pedir(
  app: AppHono,
  metodo: string,
  caminho: string,
  o: { corpo?: unknown; token?: string; ip?: string; cabecalhos?: Record<string, string> } = {},
): Promise<Resposta> {
  ultimoIp += 1;
  const res = await app.request(`/api/v1${caminho}`, {
    method: metodo,
    headers: {
      'X-Real-IP': o.ip ?? `192.0.2.${(ultimoIp % 250) + 1}`,
      'content-type': 'application/json',
      ...o.cabecalhos,
      ...(o.token ? { Authorization: `Bearer ${o.token}` } : {}),
    },
    ...(o.corpo === undefined ? {} : { body: JSON.stringify(o.corpo) }),
  });
  const texto = await res.text();
  return {
    status: res.status,
    corpo: texto ? (JSON.parse(texto) as Record<string, unknown>) : {},
    retryAfter: res.headers.get('Retry-After'),
  };
}
