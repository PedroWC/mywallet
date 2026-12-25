import { z } from 'zod';
import { CONVENCOES_COMPETENCIA } from '../competencia';

export const tipoMeioSchema = z.enum(['CREDITO', 'DEBITO', 'PIX', 'DINHEIRO', 'OUTRO']);
export const emissorSchema = z.enum(['C6', 'PICPAY', 'MERCADO_PAGO', 'GENERICO']);
export const grupoOrcamentoSchema = z.enum(['NECESSIDADES', 'DESEJOS', 'POUPANCA_DIVIDAS']);

export const nomeCadastroSchema = z
  .string()
  .trim()
  .min(1, 'Informe o nome.')
  .max(80, 'O nome pode ter no máximo 80 caracteres.');

export const diaSchema = z
  .number('Use um dia entre 1 e 31.')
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
  combustivel: z.boolean().default(false),
});

export const combustivelSchema = z.enum(['GASOLINA', 'ETANOL', 'DIESEL', 'GNV', 'OUTRO']);

export const veiculoEntradaSchema = z.object({
  nome: nomeCadastroSchema,
  combustivelPadrao: combustivelSchema.default('GASOLINA'),
});

export const listarCadastrosQuerySchema = z.object({
  incluirInativos: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});

const pctSchema = z
  .number('Use um valor entre 0 e 100.')
  .int('Use um valor entre 0 e 100.')
  .min(0, 'Use um valor entre 0 e 100.')
  .max(100, 'Use um valor entre 0 e 100.');

export const preferenciasSchema = z
  .object({
    toleranciaDias: z
      .number('Use um valor entre 0 e 10.')
      .int('Use um valor entre 0 e 10.')
      .min(0, 'Use um valor entre 0 e 10.')
      .max(10, 'Use um valor entre 0 e 10.'),
    fuso: z.string().trim().min(1).max(40),
    modoOrcamento: z.boolean(),
    incluirTerceirosNoSaldo: z.boolean(),
    usarLlm: z.boolean(),
    // Opcional: ausente mantém o gravado (clientes anteriores à convenção não a enviam).
    convencaoCompetencia: z.enum(CONVENCOES_COMPETENCIA).optional(),
    // Opcional: ausente mantém o gravado (app antigo em cache, RN-TET-01).
    tetoPorCategoria: z.boolean().optional(),
    // Opcionais: ausentes mantêm o gravado; presentes, os três juntos somando 100 (RF-ORC).
    pctNecessidades: pctSchema.optional(),
    pctDesejos: pctSchema.optional(),
    pctPoupanca: pctSchema.optional(),
    // Opcionais: ausentes mantêm o gravado (clientes anteriores aos lembretes não os enviam, RN-LEM-01).
    lembrarFaturas: z.boolean().optional(),
    lembrarFixos: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    const pcts = [v.pctNecessidades, v.pctDesejos, v.pctPoupanca];
    if (pcts.every((p) => p === undefined)) return;
    const soma = pcts.reduce<number>((a, p) => a + (p ?? 0), 0);
    if (pcts.some((p) => p === undefined) || soma !== 100) {
      ctx.addIssue({
        code: 'custom',
        path: ['pctNecessidades'],
        message: 'Os percentuais precisam somar 100.',
      });
    }
  });

// Entrada = o que o formulário edita (antes dos defaults); saída = o corpo validado enviado à API.
export type PreferenciasEntrada = z.output<typeof preferenciasSchema>;
export type MeioPagamentoForm = z.input<typeof meioPagamentoEntradaSchema>;
export type MeioPagamentoEntrada = z.output<typeof meioPagamentoEntradaSchema>;
export type CategoriaForm = z.input<typeof categoriaEntradaSchema>;
export type CategoriaEntrada = z.output<typeof categoriaEntradaSchema>;
export type VeiculoForm = z.input<typeof veiculoEntradaSchema>;
export type VeiculoEntrada = z.output<typeof veiculoEntradaSchema>;
