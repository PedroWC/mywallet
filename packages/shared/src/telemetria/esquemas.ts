import { z } from 'zod';
import { tokenSchema } from '../identity/esquemas';

/** De onde veio o erro do navegador (CHECK de `erro_cliente.origem`). */
export const ORIGENS_ERRO_CLIENTE = ['excecao', 'promessa', 'renderizacao', 'api'] as const;
export type OrigemErroCliente = (typeof ORIGENS_ERRO_CLIENTE)[number];

/** Tetos de cada campo (iguais aos `varchar` da tabela). Excesso é truncado, nunca recusado. */
export const LIMITES_ERRO_CLIENTE = {
  mensagem: 500,
  pilha: 4000,
  rota: 200,
  requestId: 64,
  versaoApp: 40,
} as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** O token de um link de uso único (convite, senha, cadastro) é credencial: nunca vai para o relato. */
function mascararSegmento(segmento: string): string {
  if (/^\d+$/.test(segmento) || UUID.test(segmento)) return ':id';
  return tokenSchema.safeParse(segmento).success ? ':token' : segmento;
}

/**
 * Só o caminho, sem query nem hash, com segmento numérico ou UUID trocado por `:id` e token por `:token`
 * (`/lancamentos/123?mes=2026-12` → `/lancamentos/:id`). Mínimo necessário (RNF-11) e agrupa melhor a triagem.
 */
export function normalizarRota(entrada: string): string {
  let caminho = entrada.trim();
  const protocolo = /^[a-z][a-z0-9+.-]*:\/\/[^/]*/i.exec(caminho);
  if (protocolo) caminho = caminho.slice(protocolo[0].length) || '/';
  caminho = caminho.split(/[?#]/)[0] ?? '';
  const normalizado = caminho.split('/').map(mascararSegmento).join('/');
  return normalizado.slice(0, LIMITES_ERRO_CLIENTE.rota);
}

/** O PostgreSQL recusa texto com byte nulo (22021); o corte em unidades UTF-16 é tolerado pelo driver. */
const semNulo = (s: string): string => s.replaceAll('\u0000', '');
const truncado = (max: number) => z.string().transform((s) => semNulo(s).slice(0, max));

/**
 * Corpo de `POST /erros-cliente` (M-14). Campo longo é TRUNCADO em vez de rejeitado: um erro grande
 * demais não pode virar 400 e se perder. Campos desconhecidos são descartados.
 */
export const erroClienteSchema = z.object({
  /** Gerado no cliente; torna o reenvio idempotente. */
  id: z.uuid(),
  mensagem: z
    .string()
    .transform((s) => semNulo(s).trim().slice(0, LIMITES_ERRO_CLIENTE.mensagem))
    .pipe(z.string().min(1)),
  pilha: truncado(LIMITES_ERRO_CLIENTE.pilha).optional(),
  origem: z.enum(ORIGENS_ERRO_CLIENTE),
  rota: z
    .string()
    .transform((s) => normalizarRota(semNulo(s)))
    .optional(),
  requestId: truncado(LIMITES_ERRO_CLIENTE.requestId).optional(),
  statusHttp: z.number().int().min(100).max(599).optional(),
  versaoApp: truncado(LIMITES_ERRO_CLIENTE.versaoApp).optional(),
  /** Relógio do cliente, só informativo; ausente, vale o do servidor. */
  ocorridoEm: z.iso.datetime().optional(),
});

export type ErroClienteEntrada = z.infer<typeof erroClienteSchema>;
