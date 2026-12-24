import { ACOES_AUDITORIA } from '../../../application/auditoria';
import { exigirAutenticado } from '../../../application/autorizacao';
import type { PlanoDoCatalogo } from '../../../application/catalogo-de-planos';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirPermissao } from '../../../application/permissoes';
import type { VigenciaDaConta } from '../../../application/vigencia-da-assinatura';
import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { Cupom } from '../domain/cobranca';
import { padraoTemLimites, temLimites } from '../domain/condicoes-de-venda';
import { cupomInvalido, cupomRepetido } from '../domain/erros';
import { somarDias } from '../domain/periodo';
import { planoEfetivoId, prazoDaConta } from './aplicar-pagamento';
import { CasoDeUsoBilling, type DepsBilling } from './deps';

type DepsDoTeste<Cx> = Pick<DepsBilling<Cx>, 'repos' | 'planos' | 'vigencia'>;

/** Plano e volta do teste; `null` = não há teste configurado ou o plano padrão não tem limites (RN-TES-01). */
async function planosDoTeste<Cx>(
  deps: DepsDoTeste<Cx>,
  cx: Cx,
): Promise<{
  teste: PlanoDoCatalogo;
  volta: PlanoDoCatalogo;
  dias: number;
  planos: PlanoDoCatalogo[];
} | null> {
  const config = await deps.repos(cx).configuracao.ler();
  if (config.planoTesteId === null) return null;
  const planos = await deps.planos(cx).listar();
  const teste = planos.find((p) => p.id === config.planoTesteId && p.ativo && !p.padrao);
  const volta = planos.find((p) => p.padrao);
  if (!teste || !volta || !padraoTemLimites(planos)) return null;
  return { teste, volta, dias: config.diasTeste, planos };
}

/** RN-TES-01: roda na transação que cria a conta (convite ou cadastro público). */
export async function iniciarTeste<Cx>(
  deps: DepsDoTeste<Cx>,
  cx: Cx,
  usuarioId: number,
  agora: Date,
): Promise<void> {
  const p = await planosDoTeste(deps, cx);
  if (!p) return;
  const vigencia = deps.vigencia(cx);
  const conta = await vigencia.travar(usuarioId);
  if (!conta || conta.vigencia.testeUsadoEm) return;
  const ate = somarDias(agora, p.dias);
  await vigencia.gravar(
    usuarioId,
    {
      ...conta.vigencia,
      planoId: p.teste.id,
      origem: 'TESTE',
      gratisAte: ate,
      fimEm: ate,
      planoAposFimId: p.volta.id,
      testeUsadoEm: agora,
    },
    agora,
  );
}

/** RN-TES-02: dias a mais do plano de teste, um cupom por conta, só para quem nunca pagou. */
export class AplicarCupom<Cx> extends CasoDeUsoBilling<{ codigo: string }, void, Cx> {
  protected override autorizar(_entrada: { codigo: string }, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    { codigo }: { codigo: string },
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<void>> {
    const usuarioId = ctx.usuarioId as number;
    const agora = this.deps.relogio.agora();
    const repos = this.deps.repos(cx);
    const p = await planosDoTeste(this.deps, cx);
    const conta = await this.deps.vigencia(cx).travar(usuarioId);
    if (!p || !conta || conta.status === 'SOMENTE_LEITURA' || conta.status === 'CANCELADA') {
      return falha(cupomInvalido());
    }
    const atual = p.planos.find((x) => x.id === planoEfetivoId(conta.vigencia, agora));
    const cupom = await repos.cupons.travarPorCodigo(codigo);
    if (!cupom || !valeAgora(cupom, agora) || !atual || !temLimites(atual)) return falha(cupomInvalido());
    // O cupom só soma ao teste ou parte do plano padrão: não troca o que o admin deu, com prazo ou sem ele.
    const comPrazo = prazoDaConta(conta.vigencia, agora).origem !== 'PADRAO';
    if (!atual.padrao && !(atual.id === p.teste.id && comPrazo)) return falha(cupomInvalido());
    if ((await repos.cobrancas.jaPagasDoUsuario(usuarioId)).length > 0) return falha(cupomInvalido());
    if (!(await repos.cupons.usar(cupom.id, usuarioId, agora))) return falha(cupomInvalido());

    await this.deps
      .vigencia(cx)
      .gravar(usuarioId, comDiasAMais(conta.vigencia, cupom.dias, p.teste.id, p.volta.id, agora), agora);
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.CUPOM_APLICADO,
      atorId: usuarioId,
      alvoId: usuarioId,
      entidade: 'cupom',
      entidadeId: cupom.id,
      detalhe: { codigo: cupom.codigo, dias: cupom.dias },
    });
    return ok(undefined);
  }
}

const valeAgora = (c: Cupom, agora: Date): boolean =>
  c.ativo && (c.validoAte === null || c.validoAte > agora) && (c.maxUsos === null || c.usos < c.maxUsos);

function comDiasAMais(
  v: VigenciaDaConta,
  dias: number,
  planoTesteId: number,
  planoVoltaId: number,
  agora: Date,
): VigenciaDaConta {
  // Só soma ao que resta do mesmo plano; o que já venceu, ou era de outro plano, não conta.
  const restante = v.planoId === planoTesteId && v.gratisAte && v.gratisAte > agora ? v.gratisAte : null;
  const ate = somarDias(restante ?? agora, dias);
  return {
    ...v,
    planoId: planoTesteId,
    origem: restante && v.origem === 'CORTESIA' ? 'CORTESIA' : 'TESTE',
    gratisAte: ate,
    fimEm: ate,
    planoAposFimId: restante ? v.planoAposFimId : planoVoltaId,
    testeUsadoEm: v.testeUsadoEm ?? agora,
  };
}

abstract class CasoDeAdmin<E, S, Cx> extends CasoDeUsoBilling<E, S, Cx> {
  protected override autorizar(_entrada: E, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'SISTEMA');
  }
}

export class ListarCupons<Cx> extends CasoDeAdmin<undefined, Cupom[], Cx> {
  protected override async executar(_e: undefined, _ctx: ContextoExecucao, cx: Cx): Promise<Result<Cupom[]>> {
    return ok(await this.deps.repos(cx).cupons.listar());
  }
}

type NovoCupom = Pick<Cupom, 'codigo' | 'dias' | 'validoAte' | 'maxUsos'>;

export class CriarCupom<Cx> extends CasoDeAdmin<NovoCupom, Cupom, Cx> {
  protected override async executar(e: NovoCupom, ctx: ContextoExecucao, cx: Cx): Promise<Result<Cupom>> {
    const cupom = await this.deps.repos(cx).cupons.criar(e, this.deps.relogio.agora());
    if (!cupom) return falha(cupomRepetido());
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.CUPOM_CRIADO,
      atorId: ctx.usuarioId,
      entidade: 'cupom',
      entidadeId: cupom.id,
      detalhe: { codigo: cupom.codigo, dias: cupom.dias, maxUsos: cupom.maxUsos },
    });
    return ok(cupom);
  }
}

export class AlterarCupom<Cx> extends CasoDeAdmin<{ id: number; ativo: boolean }, Cupom, Cx> {
  protected override async executar(
    e: { id: number; ativo: boolean },
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<Cupom>> {
    const cupom = await this.deps.repos(cx).cupons.alterarAtivo(e.id, e.ativo);
    if (!cupom) return falha(naoEncontrado());
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.CUPOM_ALTERADO,
      atorId: ctx.usuarioId,
      entidade: 'cupom',
      entidadeId: cupom.id,
      detalhe: { codigo: cupom.codigo, ativo: cupom.ativo },
    });
    return ok(cupom);
  }
}
