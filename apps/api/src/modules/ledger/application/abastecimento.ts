import { falha, naoEncontrado, ok, type Result } from '../../../shared-kernel';
import {
  type AbastecimentoVisao,
  type DadosAbastecimento,
  type EntradaAbastecimento,
  montarAbastecimento,
  verificarOdometro,
} from '../domain/abastecimento';
import { abastecimentoNaoAplicavel, entradaInvalida, veiculoInativo } from '../domain/erros';
import type { DadosLancamento } from '../domain/lancamento';
import type { RepositorioAbastecimentos } from '../domain/repositorios';

const LITROS_MAXIMOS_ML = 999_999_999;

/** O que o abastecimento precisa saber do lançamento ao qual pertence. */
export type AlvoAbastecimento = Pick<
  DadosLancamento,
  'tipo' | 'data' | 'valor' | 'parcelamentoId' | 'recorrenciaId'
>;

/**
 * Valida (RN-VEI-02..04) e monta os dados do abastecimento, sem gravar. Trava o veículo (`FOR UPDATE`)
 * antes de olhar os vizinhos do odômetro, para dois registros do mesmo carro não se atropelarem.
 * `existente` deixa editar um abastecimento já gravado num veículo que depois foi inativado (CA-03).
 */
export async function prepararAbastecimento(
  repo: RepositorioAbastecimentos,
  lancamento: AlvoAbastecimento,
  lancamentoId: number | null,
  entrada: EntradaAbastecimento,
  existente: AbastecimentoVisao | null,
): Promise<Result<DadosAbastecimento>> {
  if (lancamento.tipo !== 'DESPESA')
    return falha(abastecimentoNaoAplicavel('Só despesas podem ter abastecimento.'));
  if (lancamento.parcelamentoId !== null)
    return falha(abastecimentoNaoAplicavel('Parcelas de compra parcelada não têm abastecimento.'));
  if (lancamento.recorrenciaId !== null)
    return falha(abastecimentoNaoAplicavel('Lançamentos fixos não têm abastecimento.'));

  const veiculo = await repo.travarVeiculo(entrada.veiculoId);
  if (!veiculo) return falha(naoEncontrado());
  if (!veiculo.ativo && existente?.veiculoId !== veiculo.id) return falha(veiculoInativo());

  const dados = montarAbastecimento(entrada, {
    valor: lancamento.valor,
    combustivelPadrao: veiculo.combustivelPadrao,
  });
  // Litros derivados também respeitam o teto da coluna numeric(9,3) (o informado já é limitado no schema).
  if (dados.litrosMl > LITROS_MAXIMOS_ML)
    return falha(
      entradaInvalida(
        'abastecimento.litros',
        'Informe os litros: o valor e o preço dão um volume grande demais.',
      ),
    );
  const ponto = { data: lancamento.data, odometroKm: dados.odometroKm };
  const vizinhos = await repo.vizinhos(veiculo.id, ponto, lancamentoId);
  const coerente = verificarOdometro(ponto, vizinhos);
  return coerente.ok ? ok(dados) : coerente;
}

/** O abastecimento gravado, no formato de entrada (reaproveita as mesmas validações). */
export const comoEntrada = (a: AbastecimentoVisao): EntradaAbastecimento => ({
  veiculoId: a.veiculoId,
  odometroKm: a.odometroKm,
  precoLitro: a.precoLitroMilesimos,
  litros: a.litrosMl,
  combustivel: a.combustivel,
  tanqueCheio: a.tanqueCheio,
});

export const iguais = (a: AbastecimentoVisao, b: DadosAbastecimento): boolean =>
  a.veiculoId === b.veiculoId &&
  a.odometroKm === b.odometroKm &&
  a.precoLitroMilesimos === b.precoLitroMilesimos &&
  a.litrosMl === b.litrosMl &&
  a.combustivel === b.combustivel &&
  a.tanqueCheio === b.tanqueCheio;
