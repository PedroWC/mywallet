import { ErroDeNegocio } from '../../../shared-kernel';

export const planilhaInvalida = () =>
  new ErroDeNegocio('REGRA', 'PLANILHA_INVALIDA', 'Envie um arquivo .xlsx válido.');

export const planilhaSemAbas = () =>
  new ErroDeNegocio('REGRA', 'PLANILHA_SEM_ABAS', 'Nenhuma aba mensal reconhecida na planilha.');

export const planilhaGrandeDemais = () =>
  new ErroDeNegocio(
    'MUITO_GRANDE',
    'PLANILHA_MUITO_GRANDE',
    'A planilha pode ter no máximo 5 MB e 5.000 linhas por aba.',
  );
