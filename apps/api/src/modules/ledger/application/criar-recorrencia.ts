import type { RecorrenciaEntrada } from '@extrato/shared';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { Competencia, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { validarCamposPorTipo } from '../domain/lancamento-factory';
import type { RecorrenciaVisao } from '../domain/recorrencia';
import type { DepsLedger } from './deps';
import { resolverReferencias } from './referencias';

/** HU-13 #1 / RF-REC-01: referências do usuário e ativas (RN-ISO-02, RN-CAD-05). */
export class CriarRecorrencia<Cx> extends CasoDeUsoFinanceiro<RecorrenciaEntrada, RecorrenciaVisao, Cx> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    dados: RecorrenciaEntrada,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<RecorrenciaVisao>> {
    const inicio = Competencia.parse(dados.inicioCompetencia);
    if (!inicio.ok) return inicio;
    const refs = await resolverReferencias(this.deps.cadastros(cx, usuarioId), dados, {
      exigirAtivos: { meio: true, responsavel: true, categoria: true },
    });
    if (!refs.ok) return refs;
    const tipoValido = validarCamposPorTipo(dados, dados.meioPagamentoId === null ? null : refs.valor.meio);
    if (!tipoValido.ok) return tipoValido;
    const cota = await this.deps.guarda.garantir(cx, usuarioId, 'recorrencias', 1);
    if (!cota.ok) return cota;
    const repo = this.deps.repos(cx, usuarioId).recorrencias;
    const id = await repo.criar({
      descricao: dados.descricao,
      estabelecimento: dados.estabelecimento,
      tipo: dados.tipo,
      valorPadrao: dados.valorPadrao,
      valorVariavel: dados.valorVariavel,
      diaMes: dados.diaMes,
      meioPagamentoId: dados.meioPagamentoId,
      responsavelId: dados.responsavelId,
      categoriaId: dados.categoriaId,
      inicioCompetencia: inicio.valor,
    });
    const criada = await repo.buscar(id);
    return criada ? ok(criada) : falha(naoEncontrado());
  }
}
