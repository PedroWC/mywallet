import { ErroDeNegocio } from '../../../shared-kernel';

export const valorInvalido = () =>
  new ErroDeNegocio('VALIDACAO', 'VALOR_INVALIDO', 'Informe um valor maior que zero.', {
    erros: [{ campo: 'valor', mensagem: 'Informe um valor maior que zero.' }],
  });

export const dataInvalida = () =>
  new ErroDeNegocio('VALIDACAO', 'DATA_INVALIDA', 'A data do acerto não pode ser futura.', {
    erros: [{ campo: 'data', mensagem: 'A data do acerto não pode ser futura.' }],
  });

export const acertoComTitular = () =>
  new ErroDeNegocio('REGRA', 'ACERTO_COM_TITULAR', 'O titular não tem saldo a receber.');

export const idempotenciaConflito = () =>
  new ErroDeNegocio(
    'CONFLITO',
    'IDEMPOTENCIA_CONFLITO',
    'Esta chave de idempotência já foi usada com outros dados.',
  );

export const chaveIdempotenciaInvalida = () =>
  new ErroDeNegocio('VALIDACAO', 'IDEMPOTENCIA_CHAVE_INVALIDA', 'Idempotency-Key inválida.');
