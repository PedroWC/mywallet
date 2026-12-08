import { ErroDeNegocio } from '../../../shared-kernel';
import type { LancamentoVisao } from './lancamento';

export const valorInvalido = () =>
  new ErroDeNegocio('VALIDACAO', 'VALOR_INVALIDO', 'Informe um valor maior que zero.', {
    erros: [{ campo: 'valor', mensagem: 'Informe um valor maior que zero.' }],
  });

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
    'Este lançamento já foi conferido. Alterar valor, data ou meio, ou excluir, desfaz o vínculo com a fatura. Confirme para continuar.',
  );

export const faturaFechada = () =>
  new ErroDeNegocio('REGRA', 'FATURA_FECHADA', 'Fatura fechada. Reabra para editar este lançamento.');

export const idempotenciaConflito = () =>
  new ErroDeNegocio(
    'CONFLITO',
    'IDEMPOTENCIA_CONFLITO',
    'Esta chave de idempotência já foi usada com outros dados.',
  );

export const chaveIdempotenciaInvalida = () =>
  new ErroDeNegocio('VALIDACAO', 'IDEMPOTENCIA_CHAVE_INVALIDA', 'Idempotency-Key inválida.');
