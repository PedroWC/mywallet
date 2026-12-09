import { z } from 'zod';
import { idSchema } from '../ledger/esquemas';

export const TAMANHO_MAXIMO_PLANILHA = 5 * 1024 * 1024;
/** Teto de linhas lidas no arquivo inteiro (todas as abas), além das 5.000 por aba. */
export const LIMITE_LINHAS_PLANILHA = 20_000;
export const PALAVRAS_RECEITA_PADRAO = ['salario', 'bolsa', 'ferias', 'restituicao', 'rendimento'];
export const PALAVRAS_ESTORNO_PADRAO = ['reembolso', 'cashback', 'estorno', 'devolucao'];

const palavraSchema = z.string().trim().min(1).max(40);

export const mapeamentoPlanilhaSchema = z.object({
  proprietarios: z
    .array(
      z.object({
        valor: z.string().max(80),
        meioPagamentoId: idSchema.nullable(),
        responsavelId: idSchema.nullable(),
        ignorar: z.boolean().default(false),
      }),
    )
    .max(200)
    .default([])
    .refine((itens) => new Set(itens.map((i) => i.valor.trim())).size === itens.length, {
      message: 'Proprietário repetido no mapeamento.',
    }),
  palavrasReceita: z.array(palavraSchema).max(50).default(PALAVRAS_RECEITA_PADRAO),
  palavrasEstorno: z.array(palavraSchema).max(50).default(PALAVRAS_ESTORNO_PADRAO),
});

export type MapeamentoPlanilha = z.output<typeof mapeamentoPlanilhaSchema>;
