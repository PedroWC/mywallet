import type { UnidadeDeTrabalho } from '../../../application/base-use-case';
import type { VigenciaDaConta } from '../../../application/vigencia-da-assinatura';
import { dataNoFuso, FUSO_PADRAO, ok } from '../../../shared-kernel';
import type { AssinaturaGateway, Cobranca } from '../domain/cobranca';
import {
  type AssinaturaNoGateway,
  FalhaNoGateway,
  type GatewayDePagamento,
  type PagamentoNoGateway,
} from '../domain/gateway';
import type { RepositoriosBilling } from '../domain/repositorios';
import { confirmarPagamento, recalcularConta } from './aplicar-pagamento';
import type { DepsBilling } from './deps';
import { encerrarAssinaturaNoGateway } from './encerrar-assinatura';

/** Tipos de aviso tratados; os outros são aceitos e descartados. */
export const TIPOS_DE_EVENTO = [
  'payment',
  'subscription_preapproval',
  'subscription_authorized_payment',
] as const;
export type TipoDeEvento = (typeof TIPOS_DE_EVENTO)[number];

/** Motivo de alerta no painel, sem dado de ninguém; `null` = aplicado ou nada a fazer. */
export type Alerta = string | null;

const MOEDA = 'BRL';
const MAXIMO_POR_RODADA = 100;
const INEXISTENTE = 'RECURSO_INEXISTENTE';
/** Cerca de 2 h de espera: o aviso pode chegar antes de o recurso poder ser consultado (CA-W06). */
const TENTATIVAS_ATE_DESISTIR = 8;

type Conta = { usuarioId: number; vigencia: VigenciaDaConta };
type Alvo = { cobranca: Cobranca | null; pix: Cobranca | null; assinatura: AssinaturaGateway | null };

/**
 * RN-COB-04 a 06: traz o estado do gateway para cá. O aviso só diz o que consultar; o que vale é a resposta da
 * consulta autenticada, aplicada uma vez, com a conta travada, e nunca por cima de outra mais nova.
 */
export class SincronizadorDoGateway<Cx> {
  constructor(
    private readonly uow: UnidadeDeTrabalho<Cx>,
    private readonly deps: DepsBilling<Cx>,
    private readonly gateway: GatewayDePagamento,
    private readonly aviso: (mensagem: string, extra: Record<string, unknown>) => void,
  ) {}

  /** Esvazia a fila de avisos recebidos e a de pedidos ao gateway. Falha adia o item, não para a rodada. */
  async processarFila(): Promise<void> {
    for (let i = 0; i < MAXIMO_POR_RODADA; i++) {
      const e = await this.tx((r) => r.fila.reservarEvento(this.agora()));
      if (!e) break;
      try {
        const alerta = await this.processarRecurso(e.tipo as TipoDeEvento, e.recursoId);
        const esperar = alerta === INEXISTENTE && e.tentativas < TENTATIVAS_ATE_DESISTIR;
        await this.tx((r) =>
          esperar
            ? r.fila.adiarEvento(e, INEXISTENTE, this.agora())
            : r.fila.concluirEvento(e, alerta, this.agora()),
        );
      } catch (erro) {
        await this.registrarFalha(erro, 'evento', e.id, (motivo) =>
          this.tx((r) => r.fila.adiarEvento(e, motivo, this.agora())),
        );
      }
    }
    for (let i = 0; i < MAXIMO_POR_RODADA; i++) {
      const t = await this.tx((r) => r.fila.reservarTarefa(this.agora()));
      if (!t) break;
      try {
        if (t.tipo === 'CANCELAR_ASSINATURA') await this.gateway.cancelarAssinatura(t.alvo);
        else await this.gateway.reembolsar(t.alvo, t.chave);
        await this.tx((r) => r.fila.concluirTarefa(t.id, this.agora()));
      } catch (erro) {
        await this.registrarFalha(erro, 'tarefa', t.id, (motivo) =>
          this.tx((r) => r.fila.adiarTarefa(t, motivo, this.agora())),
        );
      }
    }
  }

  async processarRecurso(tipo: TipoDeEvento, recursoId: string): Promise<Alerta> {
    if (tipo === 'subscription_preapproval') {
      const a = await this.gateway.consultarAssinatura(recursoId);
      return a ? this.aplicarAssinatura(a) : INEXISTENTE;
    }
    let assinaturaId: string | null = null;
    let pagamentoId: string | null = recursoId;
    if (tipo === 'subscription_authorized_payment') {
      const f = await this.gateway.consultarFatura(recursoId);
      if (!f) return INEXISTENTE;
      ({ assinaturaId, pagamentoId } = f);
      if (!pagamentoId) return null;
    }
    const p = await this.gateway.consultarPagamento(pagamentoId);
    return p ? this.aplicarPagamento(p, assinaturaId) : INEXISTENTE;
  }

  /** Conferência diária (CA-W07): o que o aviso perdeu, a consulta acha. */
  async conferirTudo(): Promise<void> {
    const { pix, assinaturas } = await this.tx(async (r) => ({
      pix: await r.cobrancas.pixAConferir(this.agora()),
      assinaturas: await r.assinaturas.aConferir(),
    }));
    for (const c of pix) await this.tolerando('cobranca', c.id, () => this.conferirPix(c));
    for (const a of assinaturas) await this.tolerando('assinatura', a.id, () => this.conferirAssinatura(a));
  }

  /** Confere só a pendência da pessoa, quando ela volta da página de pagamento. */
  async conferirConta(usuarioId: number): Promise<{ aguardando: boolean }> {
    const ler = () =>
      this.tx(async (r) => ({
        pix: await r.cobrancas.pixPendente(usuarioId),
        assinatura: await r.assinaturas.viva(usuarioId),
        pagas: (await r.cobrancas.jaPagasDoUsuario(usuarioId)).filter((c) => c.status === 'PAGA'),
      }));
    const antes = await ler();
    if (antes.pix) await this.conferirPix(antes.pix);
    if (antes.assinatura) await this.conferirAssinatura(antes.assinatura);
    const { pix, assinatura, pagas } = await ler();
    const pixAberto = pix?.link != null && pix.expiraEm !== null && pix.expiraEm > this.agora();
    const cartaoSemPagamento =
      assinatura?.preapprovalId != null && !pagas.some((c) => c.assinaturaGatewayId === assinatura.id);
    return { aguardando: pixAberto || cartaoSemPagamento };
  }

  private async conferirPix(c: Cobranca): Promise<void> {
    for (const p of await this.gateway.pagamentosDaReferencia(c.referencia)) {
      await this.aplicarPagamento(p, null);
    }
  }

  private async conferirAssinatura(a: AssinaturaGateway): Promise<void> {
    if (!a.preapprovalId) return;
    const estado = await this.gateway.consultarAssinatura(a.preapprovalId);
    if (estado) await this.aplicarAssinatura(estado);
    for (const f of await this.gateway.faturasDaAssinatura(a.preapprovalId)) {
      const p = f.pagamentoId && (await this.gateway.consultarPagamento(f.pagamentoId));
      if (p) await this.aplicarPagamento(p, a.preapprovalId);
    }
  }

  async aplicarPagamento(p: PagamentoNoGateway, assinaturaId: string | null): Promise<Alerta> {
    return this.naConta(
      async (r) => {
        const alvo = await this.localizar(r, p, assinaturaId);
        return {
          dono: (alvo.cobranca ?? alvo.pix ?? alvo.assinatura) as { usuarioId: number | null } | null,
        };
      },
      async (cx, conta) => {
        const alvo = await this.localizar(this.deps.repos(cx), p, assinaturaId);
        return conta ? this.registrarPagamento(cx, conta, p, alvo) : this.pagamentoSemConta(cx, p, alvo);
      },
    );
  }

  async aplicarAssinatura(a: AssinaturaNoGateway): Promise<Alerta> {
    const localizar = async (r: RepositoriosBilling) =>
      (await r.assinaturas.porPreapproval(a.id)) ??
      (a.referencia && ehUuid(a.referencia) ? await r.assinaturas.porReferencia(a.referencia) : null);
    return this.naConta(
      async (r) => ({ dono: await localizar(r) }),
      async (cx, conta) => {
        const repos = this.deps.repos(cx);
        const agora = this.agora();
        const local = (await localizar(repos)) as AssinaturaGateway;
        // Sobra de dois cliques: tem a mesma referência, mas não é a que vale. Só sai do gateway.
        if (local.preapprovalId && local.preapprovalId !== a.id) {
          if (a.status !== 'CANCELADA') await repos.fila.enfileirar('CANCELAR_ASSINATURA', a.id, agora);
          return null;
        }
        if (local.versaoGateway && a.atualizadaEm < local.versaoGateway) return null;
        const encerradaAqui = local.status === 'CANCELADA' || local.status === 'EXPIRADA';
        if (!conta || encerradaAqui) {
          if (a.status !== 'CANCELADA') await repos.fila.enfileirar('CANCELAR_ASSINATURA', a.id, agora);
          return null;
        }
        if (a.status === 'DESCONHECIDA') return 'STATUS_DESCONHECIDO';
        if (a.valor !== local.valor || a.moeda !== MOEDA) return 'VALOR';
        await repos.assinaturas.mudar(local.id, {
          status: a.status,
          versaoGateway: a.atualizadaEm,
          ...(local.preapprovalId ? {} : { preapprovalId: a.id }),
          ...(a.status === 'PENDENTE' ? {} : { link: null }),
          ...(a.status === 'CANCELADA' ? { canceladaEm: agora } : {}),
        });
        // Checkout que nunca foi autorizado não renovava nada: o cancelamento dele não muda o prazo.
        const renovava = local.status !== 'PENDENTE';
        // Cancelada lá com o período ainda pago é a pessoa cancelando; depois do fim, é o gateway desistindo do
        // cartão, e a carência continua valendo.
        const { vigencia: v, usuarioId } = conta;
        if (a.status === 'CANCELADA' && renovava && v.origem === 'PAGA' && v.pagoAte && v.pagoAte > agora) {
          await recalcularConta(this.deps, cx, usuarioId, {
            ...v,
            renovacaoCanceladaEm: v.renovacaoCanceladaEm ?? agora,
          });
        }
        return null;
      },
    );
  }

  private async localizar(
    r: RepositoriosBilling,
    p: PagamentoNoGateway,
    assinaturaId: string | null,
  ): Promise<Alvo> {
    const referencia = p.referencia !== null && ehUuid(p.referencia) ? p.referencia : null;
    const cobranca = await r.cobrancas.porPagamento(p.id);
    const pix = referencia ? await r.cobrancas.porReferencia(referencia) : null;
    const assinatura =
      (assinaturaId ? await r.assinaturas.porPreapproval(assinaturaId) : null) ??
      (referencia ? await r.assinaturas.porReferencia(referencia) : null) ??
      (cobranca?.assinaturaGatewayId ? await r.assinaturas.porId(cobranca.assinaturaGatewayId) : null);
    // Pagamento manual tem a mesma forma de referência, mas não é do gateway.
    return { cobranca, pix: pix?.meio === 'PIX' ? pix : null, assinatura };
  }

  private async registrarPagamento(cx: Cx, conta: Conta, p: PagamentoNoGateway, alvo: Alvo): Promise<Alerta> {
    const repos = this.deps.repos(cx);
    const conhecida = alvo.cobranca;
    if (conhecida?.versaoGateway && p.atualizadoEm < conhecida.versaoGateway) return null;
    // Tentativa de Pix que não vingou: a pessoa ainda pode pagar pelo mesmo link.
    const semEfeito = p.status === 'PENDENTE' || p.status === 'RECUSADO' || p.status === 'CANCELADO';
    if (!conhecida && alvo.pix && semEfeito) return null;

    const c = conhecida ?? (await this.cobrancaDoPagamento(repos, conta.usuarioId, p, alvo));
    const doGateway = { gatewayPagamentoId: p.id, versaoGateway: p.atualizadoEm };
    if (p.status === 'DESCONHECIDO') {
      await repos.cobrancas.mudar(c.id, { ...doGateway, divergencia: 'STATUS_DESCONHECIDO' });
      return 'STATUS_DESCONHECIDO';
    }
    if (p.status === 'APROVADO') {
      // Devolução já pedida: a aprovação que chega atrasada não devolve o acesso.
      if (await repos.fila.temTarefa('REEMBOLSAR', p.id)) return null;
      // O valor combinado, nunca o da própria cobrança criada a partir deste pagamento.
      const esperado = (alvo.pix ?? alvo.assinatura ?? c).valor;
      if (c.divergencia === 'VALOR' || p.valor !== esperado || p.moeda !== MOEDA || !p.aprovadoEm) {
        await repos.cobrancas.mudar(c.id, { ...doGateway, divergencia: 'VALOR' });
        return 'VALOR';
      }
      if (c.status === 'PAGA') {
        await repos.cobrancas.mudar(c.id, doGateway);
        return null;
      }
      const encerradaEm = alvo.assinatura?.canceladaEm;
      if (encerradaEm && p.aprovadoEm > encerradaEm) {
        // O cartão foi cobrado antes de o cancelamento chegar ao gateway: devolve.
        await repos.cobrancas.mudar(c.id, { ...doGateway, divergencia: 'ASSINATURA_ENCERRADA' });
        await repos.fila.enfileirar('REEMBOLSAR', p.id, this.agora());
        return null;
      }
      await confirmarPagamento(this.deps, cx, c, conta, { em: p.aprovadoEm, ...doGateway });
      return null;
    }
    const status = STATUS_LOCAL[p.status];
    await repos.cobrancas.mudar(c.id, { ...doGateway, status, link: null });
    // RN-COB-06: o dinheiro do cartão voltou, então a assinatura que o cobrou não cobra de novo. Em disputa, espera.
    const devolvido = p.status === 'ESTORNADO' || p.status === 'CONTESTADO';
    const viva = devolvido && alvo.assinatura ? await repos.assinaturas.viva(conta.usuarioId) : null;
    const encerra = viva !== null && viva.id === alvo.assinatura?.id;
    if (encerra) await encerrarAssinaturaNoGateway(repos, conta.usuarioId, this.agora());
    if (encerra || c.status === 'PAGA') {
      const { vigencia: v } = conta;
      const canceladaEm = v.renovacaoCanceladaEm ?? (encerra && v.origem === 'PAGA' ? this.agora() : null);
      await recalcularConta(this.deps, cx, conta.usuarioId, { ...v, renovacaoCanceladaEm: canceladaEm });
    }
    if (c.status === 'PAGA') {
      await this.avisar(repos, conta.usuarioId, `PAGAMENTO_ESTORNADO:${c.id}`);
    } else if (p.status === 'RECUSADO') {
      await this.avisar(repos, conta.usuarioId, 'PAGAMENTO_RECUSADO', conta.vigencia.pagoAte);
    }
    return null;
  }

  /** A do Pix, se ainda não recebeu; senão uma nova: cada mês do cartão, ou o mesmo Pix pago duas vezes. */
  private async cobrancaDoPagamento(
    repos: RepositoriosBilling,
    usuarioId: number | null,
    p: PagamentoNoGateway,
    alvo: Alvo,
  ): Promise<Cobranca> {
    if (alvo.pix && alvo.pix.gatewayPagamentoId === null) return alvo.pix;
    const origem = (alvo.pix ?? alvo.assinatura) as Cobranca | AssinaturaGateway;
    // Nasce já fora de PENDENTE no Pix: só pode haver uma pendente por conta.
    const id = (await repos.cobrancas.criar(
      {
        referencia: crypto.randomUUID(),
        usuarioId,
        planoId: origem.planoId,
        valor: p.valor > 0 ? p.valor : origem.valor,
        meio: alvo.pix ? 'PIX' : 'CARTAO',
        ...(alvo.pix ? { status: 'EXPIRADA' as const } : { assinaturaGatewayId: origem.id }),
      },
      this.agora(),
    )) as number;
    return (await repos.cobrancas.porId(id)) as Cobranca;
  }

  /** RN-COB-06: ninguém para receber o acesso. O dinheiro volta e o admin é alertado (CA-W10). */
  private async pagamentoSemConta(cx: Cx, p: PagamentoNoGateway, alvo: Alvo): Promise<Alerta> {
    const repos = this.deps.repos(cx);
    if (alvo.cobranca?.versaoGateway && p.atualizadoEm < alvo.cobranca.versaoGateway) return null;
    const doGateway = { gatewayPagamentoId: p.id, versaoGateway: p.atualizadoEm };
    if (p.status === 'APROVADO') {
      // Mês pago antes da exclusão: é registro contábil, não há o que devolver.
      if (alvo.cobranca?.status === 'PAGA') return null;
      const c = alvo.cobranca ?? (await this.cobrancaDoPagamento(repos, null, p, alvo));
      await repos.cobrancas.mudar(c.id, { ...doGateway, divergencia: 'CONTA_EXCLUIDA' });
      await repos.fila.enfileirar('REEMBOLSAR', p.id, this.agora());
      return 'CONTA_EXCLUIDA';
    }
    const { status } = p;
    if (alvo.cobranca && (status === 'ESTORNADO' || status === 'CONTESTADO' || status === 'EM_DISPUTA')) {
      await repos.cobrancas.mudar(alvo.cobranca.id, { ...doGateway, status: STATUS_LOCAL[status] });
    }
    return null;
  }

  private async avisar(repos: RepositoriosBilling, usuarioId: number, tipo: string, em?: Date | null) {
    const referenteA = dataNoFuso(em ?? this.agora(), FUSO_PADRAO);
    await repos.avisos.registrar({ usuarioId, tipo, referenteA }, this.agora());
  }

  /** Acha o dono, trava a conta dele e aplica. A leitura decisiva é a que `aplicar` faz, já com a trava. */
  private async naConta(
    achar: (r: RepositoriosBilling) => Promise<{ dono: { usuarioId: number | null } | null }>,
    aplicar: (cx: Cx, conta: Conta | null) => Promise<Alerta>,
  ): Promise<Alerta> {
    return this.emTransacao(async (cx) => {
      const { dono } = await achar(this.deps.repos(cx));
      if (!dono) return 'REFERENCIA_DESCONHECIDA';
      const { usuarioId } = dono;
      const conta = usuarioId === null ? null : await this.deps.vigencia(cx).travar(usuarioId);
      return aplicar(cx, conta && usuarioId !== null ? { usuarioId, vigencia: conta.vigencia } : null);
    });
  }

  private async tolerando(tipo: string, id: number, fn: () => Promise<unknown>): Promise<void> {
    try {
      await fn();
    } catch (erro) {
      await this.registrarFalha(erro, tipo, id, async () => {});
    }
  }

  /** Nem o log nem a coluna `erro` levam a mensagem de um erro qualquer: só a do gateway, que é nossa (CA-S01). */
  private async registrarFalha(
    erro: unknown,
    item: string,
    id: number,
    adiar: (motivo: string) => Promise<void>,
  ): Promise<void> {
    const motivo =
      erro instanceof FalhaNoGateway ? erro.message : erro instanceof Error ? erro.name : 'desconhecido';
    this.aviso('falha ao sincronizar com o gateway de pagamento', { item, id, erro: motivo });
    await adiar(motivo.slice(0, 100));
  }

  private agora(): Date {
    return this.deps.relogio.agora();
  }

  private tx<T>(fn: (r: RepositoriosBilling) => Promise<T>): Promise<T> {
    return this.emTransacao((cx) => fn(this.deps.repos(cx)));
  }

  private async emTransacao<T>(fn: (cx: Cx) => Promise<T>): Promise<T> {
    const r = await this.uow.executar<T, never>(async (cx) => ok(await fn(cx)));
    return (r as { valor: T }).valor;
  }
}

const STATUS_LOCAL = {
  PENDENTE: 'PENDENTE',
  RECUSADO: 'RECUSADA',
  CANCELADO: 'EXPIRADA',
  ESTORNADO: 'ESTORNADA',
  CONTESTADO: 'CONTESTADA',
  EM_DISPUTA: 'CONTESTADA',
} as const;

const ehUuid = (s: string): boolean =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
