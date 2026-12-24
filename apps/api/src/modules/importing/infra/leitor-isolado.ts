import { join } from 'node:path';
import { Fila, type OpcoesFila } from '../../../infra/isolado/fila';
import { type LimitesDoIsolado, rodarIsolado } from '../../../infra/isolado/processo-isolado';
import { falha, ok, type Result } from '../../../shared-kernel';
import {
  type LeitorDePlanilha,
  leiturasOcupadas,
  type PlanilhaLida,
  planilhaGrandeDemais,
  planilhaInvalida,
} from '../domain';

const PROGRAMA = join(import.meta.dir, 'ler-planilha.programa.ts');
/** O que o programa responde; é código nosso, do mesmo deploy. */
type Resposta = { ok: true; valor: PlanilhaLida } | { ok: false; code: string };

/** RNF-08: `LeitorExcelJs` num processo à parte, com prazo, memória e no máximo 2 leituras ao mesmo tempo. */
export class LeitorIsolado implements LeitorDePlanilha {
  private readonly fila: Fila;

  constructor(private readonly opcoes: LimitesDoIsolado & OpcoesFila = {}) {
    this.fila = new Fila(opcoes);
  }

  async ler(bytes: Uint8Array): Promise<Result<PlanilhaLida>> {
    const vez = await this.fila.executar(() => rodarIsolado(PROGRAMA, { bytes }, this.opcoes));
    if (!vez.entrou) return falha(leiturasOcupadas());
    if (!vez.valor.ok) return falha(planilhaGrandeDemais());
    const r = vez.valor.saida as Resposta;
    if (r.ok) return ok(r.valor);
    return falha(r.code === 'PLANILHA_MUITO_GRANDE' ? planilhaGrandeDemais() : planilhaInvalida());
  }
}
