import { z } from 'zod';

export const tipoMeioSchema = z.enum(['CREDITO', 'DEBITO', 'PIX', 'DINHEIRO', 'OUTRO']);
export const emissorSchema = z.enum(['C6', 'PICPAY', 'MERCADO_PAGO', 'GENERICO']);
export const grupoOrcamentoSchema = z.enum(['NECESSIDADES', 'DESEJOS', 'POUPANCA_DIVIDAS']);

export const nomeCadastroSchema = z
  .string()
  .trim()
  .min(1, 'Informe o nome.')
  .max(80, 'O nome pode ter no máximo 80 caracteres.');

export const diaSchema = z
  .number()
  .int('Use um dia entre 1 e 31.')
  .min(1, 'Use um dia entre 1 e 31.')
  .max(31, 'Use um dia entre 1 e 31.');

export const meioPagamentoEntradaSchema = z
  .object({
    nome: nomeCadastroSchema,
    tipo: tipoMeioSchema,
    diaFechamento: diaSchema.nullable().default(null),
    diaVencimento: diaSchema.nullable().default(null),
    emissor: emissorSchema.nullable().default(null),
  })
  .superRefine((v, ctx) => {
    if (v.tipo !== 'CREDITO') return;
    for (const campo of ['diaFechamento', 'diaVencimento'] as const) {
      if (v[campo] === null) {
        ctx.addIssue({ code: 'custom', path: [campo], message: 'Informe o dia (1 a 31).' });
      }
    }
  });

export const responsavelEntradaSchema = z.object({ nome: nomeCadastroSchema });

export const categoriaEntradaSchema = z.object({
  nome: nomeCadastroSchema,
  grupoOrcamento: grupoOrcamentoSchema.nullable().default(null),
});

export const listarCadastrosQuerySchema = z.object({
  incluirInativos: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

export const preferenciasSchema = z.object({
  toleranciaDias: z
    .number('Use um valor entre 0 e 10.')
    .int('Use um valor entre 0 e 10.')
    .min(0, 'Use um valor entre 0 e 10.')
    .max(10, 'Use um valor entre 0 e 10.'),
  fuso: z.string().trim().min(1).max(40),
  modoOrcamento: z.boolean(),
  incluirTerceirosNoSaldo: z.boolean(),
  usarLlm: z.boolean(),
});

// Entrada = o que o formulário edita (antes dos defaults); saída = o corpo validado enviado à API.
export type MeioPagamentoForm = z.input<typeof meioPagamentoEntradaSchema>;
export type MeioPagamentoEntrada = z.output<typeof meioPagamentoEntradaSchema>;
export type CategoriaForm = z.input<typeof categoriaEntradaSchema>;
export type CategoriaEntrada = z.output<typeof categoriaEntradaSchema>;
