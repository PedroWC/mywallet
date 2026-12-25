import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { type Centavos, Competencia, dataNoFuso, ok, type Result } from '../../../shared-kernel';
import {
  avaliarOrcamento,
  avaliarTetos,
  type ConsultaResumoMes,
  calcularResumo,
  metaDoMes,
  metaVigenteEm,
  type OrcamentoAvaliado,
  politicaPara,
  type ResumoMes,
  type TetoAvaliado,
} from '../domain';
import type { DepsBudget } from './deps';

export type EntradaResumoMes = { competencia?: string };
export type SaidaResumoMes = ResumoMes & {
  orcamento: OrcamentoAvaliado | null;
  metaReserva: Centavos | null;
  /** `null` com o recurso desligado (RN-TET-01). */
  tetos: TetoAvaliado[] | null;
};

/**
 * UC-09 / HU-16 e UC-15 / HU-17: resumo da competência (ausente = a de hoje no fuso do usuário) e,
 * só com o modo ligado, a avaliação 50/30/20 (D-03, RN-ORC-01). Leitura por SQL agregado.
 */
export class ConsultarResumoMes<Cx> extends CasoDeUsoFinanceiro<EntradaResumoMes, SaidaResumoMes, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsBudget<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { competencia }: EntradaResumoMes,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<SaidaResumoMes>> {
    const consulta = this.deps.consulta(cx, usuarioId);
    await consulta.iniciarRetrato();
    const prefs = await this.deps.cadastros(cx, usuarioId).preferencias();
    const hoje = dataNoFuso(this.deps.relogio.agora(), prefs.fuso);
    let c = Competencia.daData(hoje);
    if (competencia !== undefined) {
      const p = Competencia.parse(competencia);
      if (!p.ok) return p;
      c = p.valor;
    }
    const a = await consulta.agregar(c, { hoje, incluirTerceiros: prefs.incluirTerceirosNoSaldo });
    const aReceber = await this.deps.aReceber(cx, usuarioId).totalAReceber();
    const resumo = calcularResumo(a, { competencia: c, hoje, aReceber });
    const incluido = (await this.deps.guarda.garantirFuncionalidade(cx, usuarioId, 'modo503020')).ok;
    const politica = politicaPara({ ...prefs, modoOrcamento: prefs.modoOrcamento && incluido });
    const orcamento = avaliarOrcamento(politica, a.receitas, a.consumoPorGrupo, a.naoClassificado);
    // RF-RES-02: meta vigente na competência; percentual sobre as receitas dela (realizado = `aportes`).
    const registros = await this.deps.reserva(cx, usuarioId).registrosDeMeta();
    const metaReserva = metaDoMes(metaVigenteEm(registros, c), a.receitas);
    const tetos = prefs.tetoPorCategoria
      ? await this.tetosDoMes(cx, usuarioId, consulta, c, prefs.incluirTerceirosNoSaldo)
      : null;
    return ok({ ...resumo, orcamento, metaReserva, tetos });
  }

  /** RN-TET-03..06: tetos vigentes na competência consultada contra o consumo dela. */
  private async tetosDoMes(
    cx: Cx,
    usuarioId: number,
    consulta: ConsultaResumoMes,
    c: Competencia,
    incluirTerceiros: boolean,
  ): Promise<TetoAvaliado[]> {
    const vigentes = await this.deps.tetos(cx, usuarioId).vigentesEm(c);
    const valores = new Map(vigentes.map((t) => [t.categoriaId, t.valor]));
    const categorias = await this.deps.cadastros(cx, usuarioId).categorias();
    const comTeto = categorias.flatMap((k) => {
      const teto = valores.get(k.id) ?? null;
      return teto === null ? [] : [{ categoriaId: k.id, nome: k.nome, ativa: k.ativo, teto }];
    });
    if (comTeto.length === 0) return [];
    return avaliarTetos(comTeto, await consulta.consumoPorCategoria(c, incluirTerceiros));
  }
}
