import type { PlanoDoCatalogo } from '../../../application/catalogo-de-planos';
import type { VigenciaDaConta } from '../../../application/vigencia-da-assinatura';
import { falha, ok, prazoEfetivo, type Result } from '../../../shared-kernel';
import type { Cobranca } from '../domain/cobranca';
import { temLimites } from '../domain/condicoes-de-venda';
import { contratacaoRecusada, planoInexistente } from '../domain/erros';
import type { PagamentoNaSequencia } from '../domain/periodo';
import type { MudancaDaCobranca } from '../domain/repositorios';
import { recalcularVigencia } from '../domain/vigencia';
import type { DepsBilling } from './deps';

export const prazoDaConta = (v: VigenciaDaConta, agora: Date) =>
  prazoEfetivo({ ...v, temVolta: v.planoAposFimId !== null }, agora);

/** Plano que vale agora: vencido o prazo, o de volta. */
export function planoEfetivoId(v: VigenciaDaConta, agora: Date): number {
  return prazoDaConta(v, agora).venceu && v.planoAposFimId !== null ? v.planoAposFimId : v.planoId;
}

/** Decisões 20 e 22: quem pode receber um pagamento do plano, seja pelo gateway, seja pelo admin. */
export function planoQueSeraPago(
  planos: readonly PlanoDoCatalogo[],
  planoId: number,
  v: VigenciaDaConta,
  agora: Date,
): Result<PlanoDoCatalogo> {
  const plano = planos.find((p) => p.id === planoId && p.ativo);
  if (!plano) return falha(planoInexistente());
  if (plano.padrao) return falha(contratacaoRecusada('PLANO_NAO_PAGO'));
  const atual = planos.find((p) => p.id === planoEfetivoId(v, agora));
  const { origem } = prazoDaConta(v, agora);
  // Quem testa ou já paga um plano sem limite continua podendo pagar por ele; o Fundador e a cortesia, não.
  const deGraca = origem === 'PADRAO' || origem === 'CORTESIA';
  if (deGraca && atual && !temLimites(atual)) return falha(contratacaoRecusada('PLANO_SEM_LIMITE'));
  if (origem === 'PAGA' && v.planoId !== planoId) {
    return falha(contratacaoRecusada('OUTRO_PLANO_PAGO'));
  }
  return ok(plano);
}

const naSequencia = (c: Cobranca): PagamentoNaSequencia => ({
  id: c.id,
  planoId: c.planoId,
  pagoEm: c.pagoEm as Date,
  carenciaDias: c.carenciaDias ?? 0,
  toleranciaDias: c.toleranciaDias ?? 0,
  inicioMinimo: c.inicioMinimo,
});

/** Refaz períodos e vigência a partir das cobranças `PAGA`. Exige a conta travada por `travar` nesta transação. */
export async function recalcularConta<Cx>(
  deps: DepsBilling<Cx>,
  cx: Cx,
  usuarioId: number,
  atual: VigenciaDaConta,
): Promise<void> {
  const repos = deps.repos(cx);
  const agora = deps.relogio.agora();
  const pagas = (await repos.cobrancas.jaPagasDoUsuario(usuarioId)).filter((c) => c.status === 'PAGA');
  const padrao = (await deps.planos(cx).listar()).find((p) => p.padrao);
  const { vigencia, periodos } = recalcularVigencia({
    atual,
    pagamentos: pagas.map(naSequencia),
    planoPadraoId: padrao?.id ?? atual.planoId,
    agora,
  });
  await repos.cobrancas.gravarPeriodos(periodos);
  await deps.vigencia(cx).gravar(usuarioId, vigencia, agora);
}

/** Marca a cobrança como paga e estende a vigência. Exige a conta travada nesta transação. */
export async function confirmarPagamento<Cx>(
  deps: DepsBilling<Cx>,
  cx: Cx,
  cobranca: Pick<Cobranca, 'id' | 'planoId'>,
  conta: { usuarioId: number; vigencia: VigenciaDaConta },
  pago: { em: Date } & Pick<MudancaDaCobranca, 'gatewayPagamentoId' | 'versaoGateway'>,
): Promise<void> {
  const repos = deps.repos(cx);
  const { vigencia: v } = conta;
  const { diasCarencia } = await repos.configuracao.ler();
  const { em, ...doGateway } = pago;
  // RN-COB-02: a tolerância é a carência gravada no pagamento anterior; mudar a configuração não quebra a sequência.
  const anterior = (await repos.cobrancas.jaPagasDoUsuario(conta.usuarioId))
    .filter((c) => c.status === 'PAGA' && c.pagoEm !== null && c.pagoEm <= em)
    .sort((a, b) => (b.pagoEm as Date).getTime() - (a.pagoEm as Date).getTime())[0];
  await repos.cobrancas.mudar(cobranca.id, {
    ...doGateway,
    status: 'PAGA',
    pagoEm: em,
    link: null,
    carenciaDias: diasCarencia,
    toleranciaDias: v.renovacaoCanceladaEm ? 0 : (anterior?.carenciaDias ?? diasCarencia),
    inicioMinimo: v.planoId === cobranca.planoId && v.gratisAte && v.gratisAte > em ? v.gratisAte : null,
  });
  // RN-COB-03: pagar depois de cancelar retoma a renovação.
  const retomada = v.renovacaoCanceladaEm !== null && em > v.renovacaoCanceladaEm;
  await recalcularConta(deps, cx, conta.usuarioId, retomada ? { ...v, renovacaoCanceladaEm: null } : v);
  await repos.avisos.registrar(
    {
      usuarioId: conta.usuarioId,
      tipo: `PAGAMENTO_CONFIRMADO:${cobranca.id}`,
      referenteA: deps.relogio.hoje(),
    },
    deps.relogio.agora(),
  );
}
