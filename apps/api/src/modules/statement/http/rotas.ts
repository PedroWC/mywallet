import {
  acaoItemSchema,
  camposImportacaoFaturaSchema,
  fecharFaturaSchema,
  TAMANHO_MAXIMO_PDF,
} from '@extrato/shared';
import { zValidator } from '@hono/zod-validator';
import type { MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import type { ContextoExecucao } from '../../../application/contexto';
import type { RotasV1 } from '../../../infra/http/app';
import { ganchoValidacao, responderProblema } from '../../../infra/http/problema';
import { Competencia, ErroDeNegocio, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import {
  type ContextoHttp,
  contextoDaRequisicao,
  responderResultado,
} from '../../identity/http/contexto-http';
import type { EntradaFecharFatura } from '../application/fechar-fatura';
import type { EntradaImportarFatura } from '../application/importar-fatura';
import type { CandidatoItem } from '../application/listar-candidatos';
import type { FaturaResumo } from '../application/listar-faturas';
import type { ConferenciaVisao } from '../application/montar-conferencia';
import type { EntradaResolverItem } from '../application/resolver-item';
import { pdfGrandeDemais, pdfInvalido } from '../domain';
import { paraCandidatosDto, paraConferenciaDto, paraListaFaturasDto } from './mapeadores';

type Caso<E, S> = { rodar(entrada: E, ctx: ContextoExecucao): Promise<Result<S>> };

export type DepsRotasStatement = {
  autenticado: MiddlewareHandler;
  /** RNF-08: limite próprio da importação por usuário (além do geral de `autenticado`). */
  limiteImportacao: MiddlewareHandler;
  importar: Caso<EntradaImportarFatura, ConferenciaVisao>;
  listar: Caso<undefined, FaturaResumo[]>;
  consultar: Caso<{ faturaId: number }, ConferenciaVisao>;
  candidatos: Caso<{ faturaId: number; itemId: number }, CandidatoItem[]>;
  resolver: Caso<EntradaResolverItem, ConferenciaVisao>;
  reprocessar: Caso<{ faturaId: number }, ConferenciaVisao>;
  fechar: Caso<EntradaFecharFatura, ConferenciaVisao>;
  reabrir: Caso<{ faturaId: number }, ConferenciaVisao>;
  excluir: Caso<{ faturaId: number }, void>;
};

const entradaInvalida = () => new ErroDeNegocio('VALIDACAO', 'ENTRADA_INVALIDA', 'Dados inválidos.');

/** Folga para os cabeçalhos e campos do multipart além dos 10 MB do PDF (RNF-08). */
const limiteDoCorpo = bodyLimit({
  maxSize: TAMANHO_MAXIMO_PDF + 64 * 1024,
  onError: (c) => responderProblema(c, pdfGrandeDemais()),
});

/** `:id` malformado responde o mesmo 404 do inexistente (RN-ISO-03). */
const idValido = zValidator('param', z.object({ id: z.coerce.number().int().positive() }), (r, c) =>
  r.success ? undefined : responderProblema(c, naoEncontrado()),
);

const itemValido = zValidator(
  'param',
  z.object({ id: z.coerce.number().int().positive(), itemId: z.coerce.number().int().positive() }),
  (r, c) => (r.success ? undefined : responderProblema(c, naoEncontrado())),
);

/** Só contagens no log (RNF-09/11): nada de itens, valores ou descrições. */
function logarConferencia(c: ContextoHttp, v: ConferenciaVisao, mensagem: string): void {
  c.get('logger').info(
    { fatura: { itens: v.itens.length, conferidos: v.contagem.CONFERIDO, pendencias: v.pendencias } },
    mensagem,
  );
}

const ASSINATURA_PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-

/**
 * Lê o multipart (`arquivo`, `meioPagamentoId`, `competencia`, `substituir`, `senha`). O PDF e a
 * senha ficam só em memória; nada disso, nem o nome do arquivo, vai ao log (RN-FAT-18, RNF-09/11).
 */
async function lerUpload(c: ContextoHttp): Promise<Result<EntradaImportarFatura>> {
  let form: Record<string, unknown>;
  try {
    form = await c.req.parseBody();
  } catch {
    return falha(pdfInvalido());
  }
  const { arquivo, ...campos } = form;
  const lidos = camposImportacaoFaturaSchema.safeParse(campos);
  if (!lidos.success) return falha(entradaInvalida());
  const competencia = Competencia.parse(lidos.data.competencia);
  if (!competencia.ok) return falha(entradaInvalida());
  if (!(arquivo instanceof File)) return falha(pdfInvalido());
  if (arquivo.size > TAMANHO_MAXIMO_PDF) return falha(pdfGrandeDemais());
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  if (!ASSINATURA_PDF.every((b, i) => bytes[i] === b)) return falha(pdfInvalido());
  return ok({
    bytes,
    meioPagamentoId: lidos.data.meioPagamentoId,
    competencia: competencia.valor,
    substituir: lidos.data.substituir,
    ...(lidos.data.senha === undefined ? {} : { senha: lidos.data.senha }),
  });
}

/** HU-18/19/22, UC-10/12: importar o PDF da fatura, listar as faturas e abrir a conferência. */
export function rotasStatement(v1: RotasV1, d: DepsRotasStatement): void {
  const { autenticado } = d;

  v1.post('/faturas/importar', autenticado, d.limiteImportacao, limiteDoCorpo, async (c) => {
    const upload = await lerUpload(c);
    if (!upload.ok) return responderProblema(c, upload.erro);
    const r = await d.importar.rodar(upload.valor, contextoDaRequisicao(c));
    return responderResultado(c, r, (v) => {
      // Só contagens (o request_id vem do logger filho); nada de itens, valores, arquivo ou senha.
      c.get('logger').info(
        {
          fatura: {
            itens: v.itens.length,
            conferidos: v.contagem.CONFERIDO,
            pendencias: v.pendencias,
          },
        },
        'fatura importada',
      );
      return c.json(paraConferenciaDto(v), 201);
    });
  });

  v1.get('/faturas', autenticado, async (c) => {
    const r = await d.listar.rodar(undefined, contextoDaRequisicao(c));
    return responderResultado(c, r, (fs) => c.json(paraListaFaturasDto(fs)));
  });

  v1.get('/faturas/:id', autenticado, idValido, async (c) => {
    const r = await d.consultar.rodar({ faturaId: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responderResultado(c, r, (v) => c.json(paraConferenciaDto(v)));
  });

  v1.get('/faturas/:id/itens/:itemId/candidatos', autenticado, itemValido, async (c) => {
    const { id, itemId } = c.req.valid('param');
    const r = await d.candidatos.rodar({ faturaId: id, itemId }, contextoDaRequisicao(c));
    return responderResultado(c, r, (cs) => c.json(paraCandidatosDto(cs)));
  });

  v1.patch(
    '/faturas/:id/itens/:itemId',
    autenticado,
    itemValido,
    zValidator('json', acaoItemSchema, ganchoValidacao),
    async (c) => {
      const { id, itemId } = c.req.valid('param');
      const r = await d.resolver.rodar(
        { faturaId: id, itemId, acao: c.req.valid('json') },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, (v) => {
        logarConferencia(c, v, 'item da fatura resolvido');
        return c.json(paraConferenciaDto(v));
      });
    },
  );

  v1.post('/faturas/:id/reprocessar', autenticado, idValido, async (c) => {
    const r = await d.reprocessar.rodar({ faturaId: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responderResultado(c, r, (v) => {
      logarConferencia(c, v, 'fatura reprocessada');
      return c.json(paraConferenciaDto(v));
    });
  });

  v1.post(
    '/faturas/:id/fechar',
    autenticado,
    idValido,
    zValidator('json', fecharFaturaSchema, ganchoValidacao),
    async (c) => {
      const r = await d.fechar.rodar(
        { faturaId: c.req.valid('param').id, nota: c.req.valid('json').nota },
        contextoDaRequisicao(c),
      );
      return responderResultado(c, r, (v) => {
        logarConferencia(c, v, 'fatura fechada');
        return c.json(paraConferenciaDto(v));
      });
    },
  );

  v1.post('/faturas/:id/reabrir', autenticado, idValido, async (c) => {
    const r = await d.reabrir.rodar({ faturaId: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responderResultado(c, r, (v) => {
      logarConferencia(c, v, 'fatura reaberta');
      return c.json(paraConferenciaDto(v));
    });
  });

  v1.delete('/faturas/:id', autenticado, idValido, async (c) => {
    const r = await d.excluir.rodar({ faturaId: c.req.valid('param').id }, contextoDaRequisicao(c));
    return responderResultado(c, r, () => {
      c.get('logger').info('fatura excluída');
      return c.body(null, 204);
    });
  });
}
