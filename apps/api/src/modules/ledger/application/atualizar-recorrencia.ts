import type { RecorrenciaEntrada } from '@extrato/shared';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import { CasoDeUsoFinanceiro } from '../../../application/caso-de-uso-financeiro';
import { Competencia, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import { validarCamposPorTipo } from '../domain/lancamento-factory';
import { type RecorrenciaVisao, validarEncerramento } from '../domain/recorrencia';
import type { DepsLedger } from './deps';
import { resolverReferencias } from './referencias';

export type EntradaAtualizarRecorrencia = { id: number; dados: RecorrenciaEntrada };

/** HU-13 / RN-REC-04: a edição vale só para gerações futuras; referência que mudou precisa estar ativa. */
export class AtualizarRecorrencia<Cx> extends CasoDeUsoFinanceiro<
  EntradaAtualizarRecorrencia,
  RecorrenciaVisao,
  Cx
> {
  constructor(
    uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsLedger<Cx>,
  ) {
    super(uow);
  }

  protected async executarPara(
    { id, dados }: EntradaAtualizarRecorrencia,
    usuarioId: number,
    cx: Cx,
  ): Promise<Result<RecorrenciaVisao>> {
    const repo = this.deps.repos(cx, usuarioId).recorrencias;
    const atual = await repo.buscarParaAtualizar(id);
    if (!atual) return falha(naoEncontrado());
    const inicio = Competencia.parse(dados.inicioCompetencia);
    if (!inicio.ok) return inicio;
    if (atual.fimCompetencia !== null) {
      const fim = validarEncerramento({ inicioCompetencia: inicio.valor }, atual.fimCompetencia);
      if (!fim.ok) return fim;
    }
    const refs = await resolverReferencias(this.deps.cadastros(cx, usuarioId), dados, {
      exigirAtivos: {
        meio: dados.meioPagamentoId !== atual.meioPagamentoId,
        responsavel: dados.responsavelId !== atual.responsavelId,
        categoria: dados.categoriaId !== atual.categoriaId,
      },
    });
    if (!refs.ok) return refs;
    const tipoValido = validarCamposPorTipo(dados, dados.meioPagamentoId === null ? null : refs.valor.meio);
    if (!tipoValido.ok) return tipoValido;
    await repo.atualizar(id, {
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
    const salva = await repo.buscar(id);
    return salva ? ok(salva) : falha(naoEncontrado());
  }
}
