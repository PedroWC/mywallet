import { type MapeamentoPlanilha, mapeamentoPlanilhaSchema, TAMANHO_MAXIMO_PLANILHA } from '@extrato/shared';
import type { MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { ContextoExecucao } from '../../../application/contexto';
import type { RotasV1 } from '../../../infra/http/app';
import { responderProblema } from '../../../infra/http/problema';
import { ErroDeNegocio, falha, ok, type Result } from '../../../shared-kernel';
import {
  type ContextoHttp,
  contextoDaRequisicao,
  responderResultado,
} from '../../identity/http/contexto-http';
import type { EntradaImportarPlanilha, ResultadoImportacao } from '../application/importar-planilha';
import type { PreviaPlanilhaResultado } from '../application/previa-planilha';
import { planilhaGrandeDemais, planilhaInvalida } from '../domain';
import { paraPreviaPlanilhaDto, paraResultadoImportacaoDto } from './mapeadores';

type Caso<E, S> = { rodar(entrada: E, ctx: ContextoExecucao): Promise<Result<S>> };

export type DepsRotasImporting = {
  autenticado: MiddlewareHandler;
  /** Por usuário: ler a planilha custa CPU (RNF-08). */
  limiteLeitura: MiddlewareHandler;
  previa: Caso<{ bytes: Uint8Array; mapeamento: MapeamentoPlanilha }, PreviaPlanilhaResultado>;
  importar: Caso<EntradaImportarPlanilha, ResultadoImportacao>;
};

const entradaInvalida = () => new ErroDeNegocio('VALIDACAO', 'ENTRADA_INVALIDA', 'Dados inválidos.');

/** Folga para os cabeçalhos do multipart além dos 5 MB do arquivo. */
const limiteDoCorpo = bodyLimit({
  maxSize: TAMANHO_MAXIMO_PLANILHA + 64 * 1024,
  onError: (c) => responderProblema(c, planilhaGrandeDemais()),
});

type Upload = { bytes: Uint8Array; arquivoNome: string; mapeamento: MapeamentoPlanilha };

/**
 * Lê o multipart (`arquivo`, `mapeamento` em JSON). O conteúdo fica só em memória e nunca vai ao
 * log (RNF-09, RNF-11). Sem `mapeamento` → o padrão (só na prévia).
 */
async function lerUpload(c: ContextoHttp, mapeamentoObrigatorio: boolean): Promise<Result<Upload>> {
  let form: Record<string, unknown>;
  try {
    form = await c.req.parseBody();
  } catch {
    return falha(planilhaInvalida());
  }
  const arquivo = form.arquivo;
  if (!(arquivo instanceof File)) return falha(planilhaInvalida());
  if (arquivo.size > TAMANHO_MAXIMO_PLANILHA) return falha(planilhaGrandeDemais());

  const textoMapa = form.mapeamento;
  if (textoMapa !== undefined && typeof textoMapa !== 'string') return falha(entradaInvalida());
  if (textoMapa === undefined && mapeamentoObrigatorio) return falha(entradaInvalida());
  let bruto: unknown = {};
  if (textoMapa !== undefined) {
    try {
      bruto = JSON.parse(textoMapa);
    } catch {
      return falha(entradaInvalida());
    }
  }
  const mapa = mapeamentoPlanilhaSchema.safeParse(bruto);
  if (!mapa.success) return falha(entradaInvalida());

  return ok({
    bytes: new Uint8Array(await arquivo.arrayBuffer()),
    arquivoNome: (arquivo.name || 'planilha.xlsx').slice(0, 255),
    mapeamento: mapa.data,
  });
}

/** HU-25, UC-14: prévia e importação da planilha (multipart, até 5 MB). */
export function rotasImporting(v1: RotasV1, d: DepsRotasImporting): void {
  const { autenticado, limiteLeitura } = d;

  v1.post('/importacoes/planilha/previa', autenticado, limiteLeitura, limiteDoCorpo, async (c) => {
    const upload = await lerUpload(c, false);
    if (!upload.ok) return responderProblema(c, upload.erro);
    const r = await d.previa.rodar(
      { bytes: upload.valor.bytes, mapeamento: upload.valor.mapeamento },
      contextoDaRequisicao(c),
    );
    return responderResultado(c, r, (p) => c.json(paraPreviaPlanilhaDto(p)));
  });

  v1.post('/importacoes/planilha', autenticado, limiteLeitura, limiteDoCorpo, async (c) => {
    const upload = await lerUpload(c, true);
    if (!upload.ok) return responderProblema(c, upload.erro);
    const r = await d.importar.rodar(upload.valor, contextoDaRequisicao(c));
    return responderResultado(c, r, (res) => {
      // Só contagens (o request_id vem do logger filho); nada de valores, nomes de aba ou arquivo.
      c.get('logger').info(
        {
          importacao: {
            importados: res.importados,
            jaImportados: res.jaImportados,
            ignorados: res.ignorados,
            pendencias: res.pendencias,
          },
        },
        'planilha importada',
      );
      return c.json(paraResultadoImportacaoDto(res), 201);
    });
  });
}
