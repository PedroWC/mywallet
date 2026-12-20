import { type Centavos, ErroDeNegocio, falha, ok, type Result } from '../../../shared-kernel';
import { campoNaoAplicavel } from './erros';
import type { TipoLancamento } from './lancamento';

/** Uma parte da divisão de um lançamento (#10): o responsável e a sua fração, em centavos. */
export interface ParteDivisao {
  responsavelId: number;
  valor: Centavos;
}

export type ParteDivisaoVisao = ParteDivisao & { nome: string };

const regra = (code: string, mensagem: string) =>
  new ErroDeNegocio('REGRA', code, mensagem, { erros: [{ campo: 'divisao', mensagem }] });

export const divisaoMinimoDois = () =>
  regra(
    'DIVISAO_MINIMO_DOIS',
    'Dividir exige pelo menos dois responsáveis. Para desfazer, envie a lista vazia.',
  );
export const divisaoResponsavelRepetido = () =>
  regra('DIVISAO_RESPONSAVEL_REPETIDO', 'Um responsável só pode aparecer uma vez na divisão.');
export const divisaoSomaInvalida = () =>
  regra('DIVISAO_SOMA_INVALIDA', 'A soma das partes precisa ser igual ao valor do lançamento.');
export const divisaoPrincipalAusente = () =>
  regra('DIVISAO_PRINCIPAL_AUSENTE', 'O responsável do lançamento precisa ter uma parte na divisão.');
export const lancamentoDividido = (acao: string) =>
  regra('LANCAMENTO_DIVIDIDO', `Este lançamento está dividido. Desfaça a divisão antes de ${acao}.`);

/**
 * RN-DIV-01, RN-DIV-06: só `DESPESA` e `ESTORNO` se dividem, em 2 ou mais responsáveis distintos, e a soma
 * das partes é o valor do lançamento. O responsável principal do lançamento tem parte na divisão.
 * (Existência e atividade dos responsáveis, RN-ISO-02, são conferidas no caso de uso.)
 */
export function validarDivisao(
  l: { tipo: TipoLancamento; valor: Centavos; responsavelId: number },
  partes: readonly ParteDivisao[],
): Result<void> {
  if (l.tipo !== 'DESPESA' && l.tipo !== 'ESTORNO') {
    return falha(campoNaoAplicavel('divisao', 'Só despesas e estornos podem ser divididos.'));
  }
  if (partes.length < 2) return falha(divisaoMinimoDois());
  if (new Set(partes.map((p) => p.responsavelId)).size !== partes.length) {
    return falha(divisaoResponsavelRepetido());
  }
  if (!partes.some((p) => p.responsavelId === l.responsavelId)) return falha(divisaoPrincipalAusente());
  if (partes.some((p) => !Number.isSafeInteger(p.valor) || p.valor < 1)) return falha(divisaoSomaInvalida());
  if (partes.reduce((s, p) => s + p.valor, 0) !== l.valor) return falha(divisaoSomaInvalida());
  return ok(undefined);
}
