import { ACOES_AUDITORIA } from '../../../application/auditoria';
import type { ContextoExecucao } from '../../../application/contexto';
import { exigirAlvoPermitido, exigirPermissao } from '../../../application/permissoes';
import { type Centavos, ErroDeNegocio, falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import type { Cobranca } from '../domain/cobranca';
import { padraoTemLimites } from '../domain/condicoes-de-venda';
import { chaveInvalida, chaveReutilizada, vendaIndisponivel } from '../domain/erros';
import { confirmarPagamento, planoQueSeraPago } from './aplicar-pagamento';
import { CasoDeUsoBilling } from './deps';

export type EntradaPagamentoManual = {
  usuarioId: number;
  planoId: number;
  valor: Centavos;
  recebidoEm: Date;
  observacao: string | null;
  /** `Idempotency-Key`: vira a referência da cobrança. */
  chave: string | null;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** C3: a administração recebeu por fora (Pix direto) e registra. Não depende do gateway nem da venda ligada. */
export class RegistrarPagamentoManual<Cx> extends CasoDeUsoBilling<EntradaPagamentoManual, Cobranca, Cx> {
  protected override autorizar(_entrada: EntradaPagamentoManual, ctx: ContextoExecucao): Result<void> {
    return exigirPermissao(ctx, 'PAGAMENTO_REGISTRAR');
  }

  protected override async executar(
    entrada: EntradaPagamentoManual,
    ctx: ContextoExecucao,
    cx: Cx,
  ): Promise<Result<Cobranca>> {
    if (entrada.chave === null || !UUID.test(entrada.chave)) return falha(chaveInvalida());
    const agora = this.deps.relogio.agora();
    if (entrada.recebidoEm > agora) return falha(dataFutura());
    const repos = this.deps.repos(cx);
    const planos = await this.deps.planos(cx).listar();
    if (!padraoTemLimites(planos)) return falha(vendaIndisponivel(['PLANO_PADRAO']));
    const conta = await this.deps.vigencia(cx).travar(entrada.usuarioId);
    if (!conta) return falha(naoEncontrado());
    const podeAgir = exigirAlvoPermitido(ctx, conta.papel);
    if (!podeAgir.ok) return podeAgir;

    // Com a conta travada, a segunda requisição só chega aqui depois do commit da primeira (CA-C02).
    const repetida = await repos.cobrancas.porReferencia(entrada.chave);
    if (repetida) return ehAMesma(repetida, entrada) ? ok(repetida) : falha(chaveReutilizada());
    const plano = planoQueSeraPago(planos, entrada.planoId, conta.vigencia, agora);
    if (!plano.ok) return plano;

    const id = await repos.cobrancas.criar(
      {
        referencia: entrada.chave,
        usuarioId: entrada.usuarioId,
        planoId: plano.valor.id,
        valor: entrada.valor,
        meio: 'MANUAL',
        observacao: entrada.observacao,
        ...(ctx.usuarioId === null ? {} : { registradoPor: ctx.usuarioId }),
      },
      agora,
    );
    // A mesma chave usada ao mesmo tempo em outra conta: a trava por conta não a pega, o índice único sim.
    if (id === null) return falha(chaveReutilizada());
    await confirmarPagamento(
      this.deps,
      cx,
      { id, planoId: plano.valor.id },
      { usuarioId: entrada.usuarioId, vigencia: conta.vigencia },
      { em: entrada.recebidoEm },
    );
    await this.auditar(cx, ctx, {
      acao: ACOES_AUDITORIA.PAGAMENTO_REGISTRADO,
      atorId: ctx.usuarioId,
      alvoId: entrada.usuarioId,
      entidade: 'cobranca',
      entidadeId: id,
      detalhe: { plano: plano.valor.codigo, valorCentavos: entrada.valor },
    });
    return ok((await repos.cobrancas.porId(id)) as Cobranca);
  }
}

const ehAMesma = (c: Cobranca, e: EntradaPagamentoManual): boolean =>
  c.meio === 'MANUAL' &&
  c.usuarioId === e.usuarioId &&
  c.planoId === e.planoId &&
  c.valor === e.valor &&
  c.pagoEm?.getTime() === e.recebidoEm.getTime();

const dataFutura = () =>
  new ErroDeNegocio('VALIDACAO', 'ENTRADA_INVALIDA', 'Dados inválidos.', {
    erros: [{ campo: 'recebidoEm', mensagem: 'A data do recebimento não pode ser futura.' }],
  });
