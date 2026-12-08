import { ErroDeNegocio } from '../../../shared-kernel';

export const nomeDuplicado = () =>
  new ErroDeNegocio('CONFLITO', 'NOME_DUPLICADO', 'Já existe um item com este nome.', {
    erros: [{ campo: 'nome', mensagem: 'Já existe um item com este nome.' }],
  });

export const meioCreditoSemDias = (campos: readonly string[]) =>
  new ErroDeNegocio(
    'VALIDACAO',
    'MEIO_CREDITO_SEM_DIAS',
    'Cartão de crédito exige dia de fechamento e de vencimento (1 a 31).',
    {
      erros: campos.map((campo) => ({
        campo,
        mensagem: 'Cartão de crédito exige dia de fechamento e de vencimento (1 a 31).',
      })),
    },
  );

export const cadastroEmUso = () =>
  new ErroDeNegocio(
    'CONFLITO',
    'CADASTRO_EM_USO',
    'Este item tem lançamentos vinculados. Inative em vez de excluir.',
  );

export const cadastroInativo = () =>
  new ErroDeNegocio(
    'REGRA',
    'CADASTRO_INATIVO',
    'Este item está inativo e não pode ser usado em novos lançamentos.',
  );

export const titularProtegido = () =>
  new ErroDeNegocio('REGRA', 'TITULAR_PROTEGIDO', 'O titular não pode ser excluído nem inativado.');

export const fusoInvalido = () =>
  new ErroDeNegocio('VALIDACAO', 'FUSO_INVALIDO', 'Fuso horário inválido.', {
    erros: [{ campo: 'fuso', mensagem: 'Fuso horário inválido.' }],
  });

export const percentuaisInvalidos = () =>
  new ErroDeNegocio('VALIDACAO', 'PERCENTUAIS_INVALIDOS', 'Os percentuais precisam somar 100.', {
    erros: [{ campo: 'pctNecessidades', mensagem: 'Os percentuais precisam somar 100.' }],
  });
