import { z } from 'zod';
import { ehDataCivil } from '../competencia';
import { VALOR_MAXIMO_CENTAVOS } from '../dinheiro';
import { combustivelSchema } from '../registry/esquemas';
import { normalizarEstabelecimento } from '../texto';
import { etiquetaIdsSchema } from './etiquetas';

export const tipoLancamentoSchema = z.enum(['DESPESA', 'RECEITA', 'ESTORNO', 'APORTE_RESERVA']);

export const dataCivilSchema = z.string().refine(ehDataCivil, 'Data inválida.');

export const competenciaSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Competência inválida.');

export const valorCentavosSchema = z
  .number()
  .int('Informe um valor válido.')
  .min(1, 'Informe um valor maior que zero.')
  .max(VALOR_MAXIMO_CENTAVOS, 'Valor muito alto.');

/** Maior valor de uma coluna `integer`; acima disso o banco recusa a consulta. */
export const ID_MAXIMO = 2_147_483_647;

export const idSchema = z.number().int().positive().max(ID_MAXIMO);
/** Id que chega como texto (caminho ou query). */
export const idDeTextoSchema = z.coerce.number().int().positive().max(ID_MAXIMO);

export const MENSAGEM_ESTABELECIMENTO = 'Informe o estabelecimento.';

/** Texto que normaliza para vazio ("-", "?", "***") não identifica o estabelecimento (coluna normalizada NOT NULL). */
export const temEstabelecimento = (v: string) => normalizarEstabelecimento(v) !== '';

export const estabelecimentoSchema = z
  .string()
  .trim()
  .min(1, MENSAGEM_ESTABELECIMENTO)
  .max(200, 'O estabelecimento pode ter no máximo 200 caracteres.')
  .refine(temEstabelecimento, MENSAGEM_ESTABELECIMENTO);

const observacaoSchema = z
  .string()
  .trim()
  .max(500, 'A observação pode ter no máximo 500 caracteres.')
  .nullable()
  .transform((v) => (v === '' ? null : v))
  .default(null);

/**
 * Abastecimento opcional de uma despesa (funcionalidade 8). Sem ponto flutuante: `precoLitro` em milésimos
 * de real (5,899 → 5899) e `litros` em mililitros (33,904 L → 33904); `litros` ausente é derivado do valor.
 */
export const abastecimentoEntradaSchema = z.object({
  veiculoId: idSchema,
  odometroKm: z
    .number('Informe a quilometragem.')
    .int('Informe a quilometragem.')
    .min(0, 'Informe a quilometragem.')
    .max(9_999_999, 'Quilometragem muito alta.'),
  precoLitro: z
    .number('Informe o preço do litro.')
    .int('Informe o preço do litro.')
    .min(1, 'Informe o preço do litro.')
    .max(99_999, 'Preço do litro muito alto.'),
  litros: z
    .number()
    .int('Informe os litros.')
    .min(1, 'Informe os litros.')
    .max(999_999_999, 'Litros demais.')
    .optional(),
  combustivel: combustivelSchema.optional(),
  tanqueCheio: z.boolean().default(true),
});

/** Uma parte da divisão: o responsável e quanto da compra é dele, em centavos (a soma é o valor do lançamento). */
export const divisaoParteSchema = z.object({ responsavelId: idSchema, valor: valorCentavosSchema });

export const MAX_PARTES_DA_DIVISAO = 10;

const baseLancamento = z.object({
  tipo: tipoLancamentoSchema.default('DESPESA'),
  valor: valorCentavosSchema,
  data: dataCivilSchema.optional(),
  // Só o aporte à reserva dispensa a descrição ("Reserva"), o meio e o responsável (RN-RES-07).
  estabelecimento: estabelecimentoSchema.optional(),
  observacao: observacaoSchema,
  meioPagamentoId: idSchema.nullable().default(null),
  responsavelId: idSchema.optional(),
  categoriaId: idSchema.nullable().default(null),
  pagoComReserva: z.boolean().default(false),
  competencia: competenciaSchema.nullable().default(null),
  confirmarDuplicidade: z.boolean().default(false),
  abastecimento: abastecimentoEntradaSchema.optional(),
  // #10: ausente = não mexe (na edição, mantém a divisão gravada); `[]` = desfaz; 2+ partes = divide (RN-DIV-01).
  divisao: z.array(divisaoParteSchema).max(MAX_PARTES_DA_DIVISAO, 'Divisão com partes demais.').optional(),
  // #8: ausente = não mexe (na edição); `[]` = limpa as etiquetas.
  etiquetaIds: etiquetaIdsSchema.optional(),
});

export const DESCRICAO_APORTE = 'Reserva';

type CamposPorTipo = {
  pagoComReserva: boolean;
  tipo: string;
  meioPagamentoId: number | null;
  responsavelId?: number | undefined;
  estabelecimento?: string | undefined;
};

/** Obrigatórios fora do aporte à reserva: o aporte não tem meio, e descrição e responsável são automáticos. */
function regrasPorTipo(v: CamposPorTipo, ctx: z.RefinementCtx): void {
  if (v.pagoComReserva && v.tipo !== 'DESPESA') {
    ctx.addIssue({
      code: 'custom',
      path: ['pagoComReserva'],
      message: 'Só despesas podem ser pagas com a reserva.',
    });
  }
  if (v.tipo === 'APORTE_RESERVA') return;
  if (v.meioPagamentoId === null) {
    ctx.addIssue({ code: 'custom', path: ['meioPagamentoId'], message: 'Escolha o meio de pagamento.' });
  }
  if (v.responsavelId === undefined) {
    ctx.addIssue({ code: 'custom', path: ['responsavelId'], message: 'Escolha o responsável.' });
  }
  if (v.estabelecimento === undefined) {
    ctx.addIssue({ code: 'custom', path: ['estabelecimento'], message: MENSAGEM_ESTABELECIMENTO });
  }
}

const aplicarDescricaoDoAporte = <T extends { estabelecimento?: string | undefined }>(v: T) => ({
  ...v,
  estabelecimento: v.estabelecimento ?? DESCRICAO_APORTE,
});

export const lancamentoEntradaSchema = baseLancamento
  .superRefine(regrasPorTipo)
  .transform(aplicarDescricaoDoAporte);

export const lancamentoAtualizacaoSchema = baseLancamento
  .extend({
    data: dataCivilSchema,
    // Omitida = mantém (manual, ou gravada se data e meio não mudaram); null = volta à automática (RN-LAN-04/05).
    competencia: competenciaSchema.nullable().optional(),
    confirmarConferido: z.boolean().default(false),
    // Omitido = mantém o gravado; null = remove (ex.: a categoria deixou de ser de combustível, Q-2).
    abastecimento: abastecimentoEntradaSchema.nullable().optional(),
  })
  .superRefine(regrasPorTipo)
  .transform(aplicarDescricaoDoAporte);

const booleanoTexto = z.enum(['true', 'false']).transform((v) => v === 'true');

export const filtroLancamentosSchema = z
  .object({
    competencia: competenciaSchema.optional(),
    /** Dia exato (AAAA-MM-DD): o dia clicado no calendário do Mês. */
    data: dataCivilSchema.optional(),
    meioId: idDeTextoSchema.optional(),
    responsavelId: idDeTextoSchema.optional(),
    categoriaId: idDeTextoSchema.optional(),
    semCategoria: z.literal('true').optional(),
    tipo: tipoLancamentoSchema.optional(),
    texto: z
      .string()
      .trim()
      .max(100)
      .transform((v) => (v === '' ? undefined : v))
      .optional(),
    conferido: booleanoTexto.optional(),
    origem: z.enum(['APP', 'AGENTE']).optional(),
    etiquetaId: idDeTextoSchema.optional(),
    pagina: z.coerce.number().int().min(1).max(ID_MAXIMO).default(1),
    tamanho: z.coerce.number().int().min(1).max(100).default(50),
  })
  .superRefine((v, ctx) => {
    if (v.categoriaId !== undefined && v.semCategoria) {
      ctx.addIssue({
        code: 'custom',
        path: ['categoriaId'],
        message: 'Use categoria ou "sem categoria", não os dois.',
      });
    }
  });

export const sugestoesQuerySchema = z.object({
  prefixo: z.string().trim().min(2).max(100),
});

export const excluirLancamentoQuerySchema = z.object({
  confirmarConferido: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

/** `GET /veiculos/:id/estatisticas`: sem `de`/`ate`, os últimos 12 meses até hoje (fuso do usuário). */
export const estatisticasVeiculoQuerySchema = z
  .object({
    de: dataCivilSchema.optional(),
    ate: dataCivilSchema.optional(),
    agrupar: z.enum(['mes', 'trimestre', 'ano']).default('mes'),
  })
  .superRefine((v, ctx) => {
    if (v.de !== undefined && v.ate !== undefined && v.de > v.ate) {
      ctx.addIssue({ code: 'custom', path: ['de'], message: 'A data inicial não pode ser depois da final.' });
    }
  });

export type AbastecimentoEntrada = z.output<typeof abastecimentoEntradaSchema>;

export const competenciaAlvoSchema = z.object({ competencia: competenciaSchema });

/** HU-21 #2: "Mover para a próxima fatura"; conferido exige confirmação (RN-LAN-08). */
export const moverCompetenciaSchema = z.object({
  competencia: competenciaSchema,
  confirmarConferido: z.boolean().default(false),
});

/** Edição em lote de categoria e/ou responsável (até 100 lançamentos). */
export const edicaoEmLoteSchema = z
  .object({
    ids: z
      .array(idSchema)
      .min(1, 'Selecione ao menos um lançamento.')
      .max(100, 'Selecione no máximo 100 lançamentos.')
      .refine((a) => new Set(a).size === a.length, 'Lançamentos repetidos.'),
    categoriaId: idSchema.optional(),
    responsavelId: idSchema.optional(),
    /** #8: acrescenta esta etiqueta a todos (RN-ETQ-05: nada mais muda). */
    etiquetarComId: idSchema.optional(),
    /** #8: tira esta etiqueta de todos. */
    removerEtiquetaId: idSchema.optional(),
  })
  .refine(
    (v) =>
      v.categoriaId !== undefined ||
      v.responsavelId !== undefined ||
      v.etiquetarComId !== undefined ||
      v.removerEtiquetaId !== undefined,
    'Escolha a categoria, o responsável ou uma etiqueta.',
  );

export const exportarMesQuerySchema = z.object({ competencia: competenciaSchema });
