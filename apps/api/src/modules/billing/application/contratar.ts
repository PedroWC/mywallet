import { ACOES_AUDITORIA, type Auditor } from '../../../application/auditoria';
import { exigirAutenticado } from '../../../application/autorizacao';
import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import type { ContextoExecucao } from '../../../application/contexto';
import { type Centavos, falha, ok, type Result } from '../../../shared-kernel';
import { faltasParaRenovar } from '../domain/condicoes-de-venda';
import {
  aceiteObrigatorio,
  assinaturaJaAtiva,
  contratacaoRecusada,
  emailPagadorObrigatorio,
  gatewayIndisponivel,
  planoInexistente,
  vendaIndisponivel,
} from '../domain/erros';
import { FalhaNoGateway, type GatewayDePagamento } from '../domain/gateway';
import { somarDias } from '../domain/periodo';
import type { RepositoriosBilling } from '../domain/repositorios';
import { planoQueSeraPago, prazoDaConta } from './aplicar-pagamento';
import { CasoDeUsoBilling, condicoesQueFaltam, type DepsBilling } from './deps';
import { encerrarAssinaturaNoGateway } from './encerrar-assinatura';

export type EntradaContratar = {
  planoId: number;
  meio: 'CARTAO' | 'PIX';
  emailPagador?: string | undefined;
};
export type Contratacao = { meio: 'CARTAO' | 'PIX'; link: string; expiraEm: Date };

/** RN-COB-07: quanto vale um link de pagamento e quando abre a renovação. */
const VALIDADE_DO_LINK_DIAS = 1;
const RENOVACAO_ABRE_DIAS = 10;

type Preparada = {
  id: number;
  referencia: string;
  descricao: string;
  valor: Centavos;
  expiraEm: Date;
  /** Já pedido ao gateway antes: repetir devolve o mesmo (CA-G02). */
  link: string | null;
};

/** Primeira etapa: confere tudo e deixa a cobrança registrada ANTES de falar com o gateway. */
class PrepararContratacao<Cx> extends CasoDeUsoBilling<EntradaContratar, Preparada, Cx> {
  protected override autorizar(_entrada: EntradaContratar, ctx: ContextoExecucao): Result<void> {
    return exigirAutenticado(ctx);
  }

  protected override async executar(
    e: EntradaContratar,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<Preparada>> {
    const usuarioId = ctx.usuarioId as number;
    const agora = this.deps.relogio.agora();
    const repos = this.deps.repos(cx);
    const planos = await this.deps.planos(cx).listar();
    const conta = await this.deps.vigencia(cx).travar(usuarioId);
    const prazo = conta && prazoDaConta(conta.vigencia, agora);
    // RN-COB-01: desligar a venda, ou perder uma condição dela, não tira de quem já paga por Pix o mês seguinte.
    const renovaNoPix = e.meio === 'PIX' && prazo?.origem === 'PAGA' && conta?.vigencia.planoId === e.planoId;
    const faltasDaVenda = condicoesQueFaltam(this.deps, planos);
    const faltas = renovaNoPix ? faltasParaRenovar(faltasDaVenda) : faltasDaVenda;
    const { vendaAtiva } = await repos.configuracao.ler();
    if (faltas.length > 0 || (!vendaAtiva && !renovaNoPix)) return falha(vendaIndisponivel(faltas));
    if (await this.deps.faltaAceite(cx, usuarioId)) return falha(aceiteObrigatorio());
    if (e.meio === 'CARTAO' && !e.emailPagador) return falha(emailPagadorObrigatorio());

    if (!conta || !prazo || conta.status === 'SOMENTE_LEITURA' || conta.status === 'CANCELADA') {
      return falha(contratacaoRecusada('CONTA_RESTRITA'));
    }
    const plano = planoQueSeraPago(planos, e.planoId, conta.vigencia, agora);
    if (!plano.ok) return plano;
    const { precoMensal, nome } = plano.valor;
    if (precoMensal === null) return falha(planoInexistente());

    const viva = await repos.assinaturas.viva(usuarioId);
    if (viva && viva.status !== 'PENDENTE') return falha(assinaturaJaAtiva());
    if (prazo.pagoAte && prazo.pagoAte > somarDias(agora, RENOVACAO_ABRE_DIAS)) {
      return falha(contratacaoRecusada('PERIODO_AINDA_PAGO'));
    }

    const pedido = {
      usuarioId,
      planoId: plano.valor.id,
      valor: precoMensal,
      expiraEm: somarDias(agora, VALIDADE_DO_LINK_DIAS),
    };
    const preparar = e.meio === 'PIX' ? this.prepararPix : this.prepararCartao;
    const linha = await preparar.call(this, repos, pedido, agora);
    if (!linha.link) {
      await this.auditar(cx, ctx, {
        acao: ACOES_AUDITORIA.CONTRATACAO_INICIADA,
        atorId: usuarioId,
        alvoId: usuarioId,
        entidade: e.meio === 'PIX' ? 'cobranca' : 'assinatura_gateway',
        entidadeId: linha.id,
        detalhe: { plano: plano.valor.codigo, meio: e.meio, valorCentavos: precoMensal },
      });
    }
    return ok({ ...linha, valor: precoMensal, descricao: `Extrato: plano ${nome}, 1 mês` });
  }

  private async prepararPix(repos: RepositoriosBilling, p: Pedido, agora: Date): Promise<LinhaPreparada> {
    // Trocou para o Pix: o checkout de cartão que ficou aberto não pode mais cobrar.
    await encerrarAssinaturaNoGateway(repos, p.usuarioId, agora);
    await repos.cobrancas.expirarPixPendente(p.usuarioId, agora);
    const aberta = await repos.cobrancas.pixPendente(p.usuarioId);
    if (aberta?.expiraEm && aberta.planoId === p.planoId && aberta.valor === p.valor) {
      return { id: aberta.id, referencia: aberta.referencia, expiraEm: aberta.expiraEm, link: aberta.link };
    }
    await repos.cobrancas.expirarPixPendente(p.usuarioId, null);
    const referencia = crypto.randomUUID();
    const id = (await repos.cobrancas.criar({ ...p, referencia, meio: 'PIX' }, agora)) as number;
    return { id, referencia, expiraEm: p.expiraEm, link: null };
  }

  private async prepararCartao(repos: RepositoriosBilling, p: Pedido, agora: Date): Promise<LinhaPreparada> {
    // Trocou para o cartão: o Pix aberto não fica "aguardando". O link ainda pode ser pago lá, e aí vale um mês.
    await repos.cobrancas.expirarPixPendente(p.usuarioId, null);
    const aberta = await repos.assinaturas.viva(p.usuarioId);
    const reaproveita =
      aberta?.expiraEm &&
      aberta.preapprovalId === null &&
      aberta.expiraEm > agora &&
      aberta.planoId === p.planoId &&
      aberta.valor === p.valor;
    if (reaproveita && aberta.expiraEm) {
      return { id: aberta.id, referencia: aberta.referencia, expiraEm: aberta.expiraEm, link: null };
    }
    // Vencida, ou com outro e-mail de pagador: a anterior é cancelada e nasce outra (CA-G06).
    await encerrarAssinaturaNoGateway(repos, p.usuarioId, agora);
    const referencia = crypto.randomUUID();
    const id = await repos.assinaturas.criar({ ...p, referencia }, agora);
    return { id, referencia, expiraEm: p.expiraEm, link: null };
  }
}

type Pedido = { usuarioId: number; planoId: number; valor: Centavos; expiraEm: Date };
type LinhaPreparada = Pick<Preparada, 'id' | 'referencia' | 'expiraEm' | 'link'>;

/**
 * C1, RN-COB-07. Registra a cobrança, fala com o gateway FORA de transação (até 10 s sem segurar conexão) e guarda o
 * link. O acesso não muda aqui: só a confirmação do pagamento o libera (CA-G01).
 */
export class ContratarPlano<Cx> {
  private readonly preparar: PrepararContratacao<Cx>;

  constructor(
    private readonly uow: UnidadeDeTrabalho<Cx>,
    auditor: (cx: Cx) => Auditor,
    private readonly deps: DepsBilling<Cx>,
    private readonly aviso: (mensagem: string, extra: Record<string, unknown>) => void,
  ) {
    this.preparar = new PrepararContratacao(uow, auditor, deps);
  }

  async rodar(e: EntradaContratar, ctx: ContextoExecucao): Promise<Result<Contratacao>> {
    const pronta = await this.preparar.rodar(e, ctx);
    if (!pronta.ok) return pronta;
    const p = pronta.valor;
    if (p.link) return ok({ meio: e.meio, link: p.link, expiraEm: p.expiraEm });
    const gateway = this.deps.gateway as GatewayDePagamento;
    try {
      if (e.meio === 'PIX') {
        const { link } = await gateway.criarCheckoutPix(p);
        return ok({ meio: 'PIX', link: await this.guardarPix(p.id, link), expiraEm: p.expiraEm });
      }
      const criada = await gateway.criarAssinatura({ ...p, emailPagador: e.emailPagador as string });
      const link = await this.guardarAssinatura(p.id, criada);
      return link ? ok({ meio: 'CARTAO', link, expiraEm: p.expiraEm }) : falha(gatewayIndisponivel());
    } catch (erro) {
      if (!(erro instanceof FalhaNoGateway)) throw erro;
      this.aviso('gateway de pagamento indisponível ao contratar', { erro: erro.message, meio: e.meio });
      return falha(gatewayIndisponivel());
    }
  }

  /** Dois cliques juntos: fica o primeiro link gravado, e os dois recebem o mesmo. */
  private async guardarPix(id: number, link: string): Promise<string> {
    return this.emTransacao(async (repos) => {
      const c = await repos.cobrancas.porIdParaAtualizar(id);
      if (c?.link) return c.link;
      if (c?.status === 'PENDENTE') await repos.cobrancas.mudar(id, { link });
      return link;
    });
  }

  /** `null` = a assinatura foi substituída ou a conta saiu enquanto o gateway respondia. */
  private async guardarAssinatura(id: number, criada: { id: string; link: string }): Promise<string | null> {
    return this.emTransacao(async (repos) => {
      const a = await repos.assinaturas.porIdParaAtualizar(id);
      if (a?.preapprovalId === criada.id) return criada.link;
      if (a?.status === 'PENDENTE' && a.preapprovalId === null) {
        await repos.assinaturas.mudar(id, { preapprovalId: criada.id, link: criada.link });
        return criada.link;
      }
      // Sobrou uma assinatura no gateway que ninguém aqui conhece: cancela.
      await repos.fila.enfileirar('CANCELAR_ASSINATURA', criada.id, this.deps.relogio.agora());
      return a?.status === 'PENDENTE' ? a.link : null;
    });
  }

  private async emTransacao<T>(fn: (repos: RepositoriosBilling) => Promise<T>): Promise<T> {
    const r = await this.uow.executar<T, never>(async (cx) => ok(await fn(this.deps.repos(cx))));
    return (r as { valor: T }).valor;
  }
}
