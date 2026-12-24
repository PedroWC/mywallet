import { ErroDeNegocio } from '../../../shared-kernel';
import type { LancamentoVisao } from './lancamento';

export const valorInvalido = () =>
  new ErroDeNegocio('VALIDACAO', 'VALOR_INVALIDO', 'Informe um valor maior que zero.', {
    erros: [{ campo: 'valor', mensagem: 'Informe um valor maior que zero.' }],
  });

/** Estabelecimento que normaliza para vazio ("-", "?"): a coluna normalizada é NOT NULL. */
export const estabelecimentoVazio = () =>
  new ErroDeNegocio('VALIDACAO', 'ENTRADA_INVALIDA', 'Dados inválidos.', {
    erros: [{ campo: 'estabelecimento', mensagem: 'Informe o estabelecimento.' }],
  });

export const entradaInvalida = (campo: string, mensagem: string) =>
  new ErroDeNegocio('VALIDACAO', 'ENTRADA_INVALIDA', 'Dados inválidos.', { erros: [{ campo, mensagem }] });

export const dataMuitoFutura = () =>
  new ErroDeNegocio(
    'VALIDACAO',
    'DATA_MUITO_FUTURA',
    'A data não pode passar de 366 dias à frente de hoje.',
    { erros: [{ campo: 'data', mensagem: 'A data não pode passar de 366 dias à frente de hoje.' }] },
  );

export const reservaSoDespesa = () =>
  new ErroDeNegocio('VALIDACAO', 'RESERVA_SO_DESPESA', 'Só despesas podem ser pagas com a reserva.', {
    erros: [{ campo: 'pagoComReserva', mensagem: 'Só despesas podem ser pagas com a reserva.' }],
  });

/** RN-LAN-12: o campo não faz sentido para o tipo do lançamento; o servidor recusa em vez de ignorar. */
export const campoNaoAplicavel = (campo: string, mensagem: string) =>
  new ErroDeNegocio('REGRA', 'LANCAMENTO_CAMPO_NAO_APLICAVEL', mensagem, { erros: [{ campo, mensagem }] });

export const tipoNaoPermitidoAoAgente = () =>
  new ErroDeNegocio('REGRA', 'LANCAMENTO_TIPO_NAO_PERMITIDO', 'O agente só registra despesas e estornos.', {
    erros: [{ campo: 'tipo', mensagem: 'O agente só registra despesas e estornos.' }],
  });

const dataBR = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

export const possivelDuplicidade = (duplicados: LancamentoVisao[]) =>
  new ErroDeNegocio(
    'CONFLITO',
    'POSSIVEL_DUPLICIDADE',
    `Já existe um lançamento igual em ${dataBR(duplicados[0]?.data ?? '0000-00-00')}. Salvar mesmo assim?`,
    { duplicados },
  );

export const confirmacaoConferidoNecessaria = () =>
  new ErroDeNegocio(
    'CONFLITO',
    'CONFIRMACAO_CONFERIDO_NECESSARIA',
    'Este lançamento já foi conferido. Alterar valor, data, meio ou competência, ou excluir, desfaz o vínculo com a fatura. Confirme para continuar.',
  );

export const faturaFechada = () =>
  new ErroDeNegocio('REGRA', 'FATURA_FECHADA', 'Fatura fechada. Reabra para editar este lançamento.');

/** RN-LAN-13: passou do prazo para desfazer a exclusão. */
export const restauracaoExpirada = () =>
  new ErroDeNegocio(
    'CONFLITO',
    'RESTAURACAO_EXPIRADA',
    'O prazo para desfazer a exclusão passou. Lance de novo, se precisar.',
  );

/** RN-LAN-16: o que o lançamento usava sumiu ou o lugar dele foi ocupado. Sem dizer o quê, nem dado do lançamento. */
export const restauracaoIndisponivel = () =>
  new ErroDeNegocio(
    'CONFLITO',
    'RESTAURACAO_INDISPONIVEL',
    'Não dá mais para desfazer: algo que este lançamento usava mudou depois da exclusão.',
  );

export const idempotenciaConflito = () =>
  new ErroDeNegocio(
    'CONFLITO',
    'IDEMPOTENCIA_CONFLITO',
    'Esta chave de idempotência já foi usada com outros dados.',
  );

export const chaveIdempotenciaInvalida = () =>
  new ErroDeNegocio('VALIDACAO', 'IDEMPOTENCIA_CHAVE_INVALIDA', 'Idempotency-Key inválida.');

export const recorrenciaComLancamentos = () =>
  new ErroDeNegocio(
    'CONFLITO',
    'RECORRENCIA_COM_LANCAMENTOS',
    'Este fixo já gerou lançamentos. Encerre em vez de excluir.',
  );

export const encerramentoInvalido = () =>
  new ErroDeNegocio('VALIDACAO', 'ENCERRAMENTO_INVALIDO', 'O encerramento não pode ser antes do início.', {
    erros: [{ campo: 'fimCompetencia', mensagem: 'O encerramento não pode ser antes do início.' }],
  });

export const competenciaMuitoFutura = () =>
  new ErroDeNegocio('REGRA', 'COMPETENCIA_MUITO_FUTURA', 'Só é possível gerar fixos até 12 meses à frente.');

/** UX_LANC_RECORRENCIA_COMP: um lançamento por fixo e competência (RN-REC-04). */
export const fixoJaGeradoNaCompetencia = () =>
  new ErroDeNegocio('CONFLITO', 'FIXO_JA_GERADO_NA_COMPETENCIA', 'Este fixo já foi gerado nesse mês.');

/** Parcelamento: a primeira competência informada vai até 12 meses à frente da atual. */
export const primeiraCompetenciaMuitoFutura = () => {
  const mensagem = 'A primeira parcela pode ser no máximo 12 meses à frente.';
  return new ErroDeNegocio('REGRA', 'COMPETENCIA_MUITO_FUTURA', mensagem, {
    erros: [{ campo: 'primeiraCompetencia', mensagem }],
  });
};

export const parcelamentoCancelado = () =>
  new ErroDeNegocio('CONFLITO', 'PARCELAMENTO_CANCELADO', 'Este parcelamento já foi cancelado.');

/** RN-VEI-03: só despesa à vista (nem parcela, nem fixo) pode ter abastecimento. */
export const abastecimentoNaoAplicavel = (motivo: string) =>
  new ErroDeNegocio('REGRA', 'ABASTECIMENTO_NAO_APLICAVEL', motivo, {
    erros: [{ campo: 'abastecimento', mensagem: motivo }],
  });

export const veiculoInativo = () =>
  new ErroDeNegocio(
    'REGRA',
    'VEICULO_INATIVO',
    'Este veículo está inativo e não pode receber abastecimentos.',
    {
      erros: [{ campo: 'abastecimento.veiculoId', mensagem: 'Este veículo está inativo.' }],
    },
  );

const km = (n: number) => `${n.toLocaleString('pt-BR')} km`;

/** RN-VEI-04: o odômetro cresce com a data; a mensagem traz os km vizinhos para o usuário corrigir. */
export const odometroIncoerente = (anterior: number | null, proximo: number | null) => {
  const partes: string[] = [];
  if (anterior !== null) partes.push(`o abastecimento anterior tem ${km(anterior)}`);
  if (proximo !== null) partes.push(`o seguinte tem ${km(proximo)}`);
  const mensagem = `A quilometragem não bate com o histórico do veículo: ${partes.join(' e ')}.`;
  return new ErroDeNegocio('REGRA', 'ODOMETRO_INCOERENTE', mensagem, {
    erros: [{ campo: 'abastecimento.odometroKm', mensagem }],
    kmAnterior: anterior,
    kmSeguinte: proximo,
  });
};
