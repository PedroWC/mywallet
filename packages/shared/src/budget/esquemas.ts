import { z } from 'zod';
import { competenciaSchema } from '../ledger/esquemas';

export const resumoMesQuerySchema = z.object({ competencia: competenciaSchema.optional() });
