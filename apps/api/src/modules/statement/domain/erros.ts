import { ErroDeNegocio } from '../../../shared-kernel';
import type { StatusItem } from './fatura';

/** `importadaEm` vazio (corrida em que a outra fatura sumiu) → mensagem sem data. */
export const faturaJaImportada = (faturaId: number, importadaEm: string) =>
  new ErroDeNegocio(
    'CONFLITO',
    'FATURA_JA_IMPORTADA',
    importadaEm === '' ? 'Este PDF já foi importado.' : `Este PDF já foi importado em ${importadaEm}.`,
    { faturaId },
  );

export const faturaExistente = (faturaId: number) =>
  new ErroDeNegocio(
    'CONFLITO',
    'FATURA_EXISTENTE',
    'Já existe uma fatura deste cartão neste mês. Deseja substituir os itens?',
    { faturaId },
  );

export const faturaJaFechada = () =>
  new ErroDeNegocio('CONFLITO', 'FATURA_JA_FECHADA', 'Esta fatura está fechada. Reabra para alterar.');

export const faturaNaoFechada = () =>
  new ErroDeNegocio('CONFLITO', 'FATURA_NAO_FECHADA', 'Esta fatura não está fechada.');

export const faturaNaoReconhecida = () =>
  new ErroDeNegocio(
    'REGRA',
    'FATURA_NAO_RECONHECIDA',
    'Não foi possível ler os itens desta fatura. Nada foi enviado a terceiros.',
  );

export const faturaComPendencias = (pendencias: { status: StatusItem; quantidade: number }[]) =>
  new ErroDeNegocio('CONFLITO', 'FATURA_COM_PENDENCIAS', 'Resolva os itens pendentes antes de fechar.', {
    pendencias,
  });

export const notaFechamentoObrigatoria = () =>
  new ErroDeNegocio(
    'VALIDACAO',
    'NOTA_FECHAMENTO_OBRIGATORIA',
    'Explique a diferença na nota de fechamento.',
    {
      erros: [{ campo: 'nota' }],
    },
  );

export const pdfInvalido = () => new ErroDeNegocio('REGRA', 'PDF_INVALIDO', 'Envie um arquivo PDF válido.');

export const pdfGrandeDemais = () =>
  new ErroDeNegocio('MUITO_GRANDE', 'PDF_MUITO_GRANDE', 'O PDF pode ter no máximo 10 MB e 50 páginas.');

export const pdfComSenha = () =>
  new ErroDeNegocio('REGRA', 'PDF_COM_SENHA', 'Este PDF tem senha. Informe a senha para continuar.');

export const senhaPdfIncorreta = () =>
  new ErroDeNegocio('REGRA', 'SENHA_PDF_INCORRETA', 'Senha do PDF incorreta.', {
    erros: [{ campo: 'senha' }],
  });

export const meioNaoECredito = () =>
  new ErroDeNegocio('REGRA', 'MEIO_NAO_E_CREDITO', 'Escolha um cartão de crédito.');

export const acaoInvalidaParaItem = () =>
  new ErroDeNegocio('CONFLITO', 'ACAO_INVALIDA_PARA_ITEM', 'Esta ação não vale para o item neste estado.');

export const lancamentoJaVinculado = () =>
  new ErroDeNegocio('CONFLITO', 'LANCAMENTO_JA_VINCULADO', 'Este lançamento já está vinculado a outro item.');

export const lancamentoIncompativel = () =>
  new ErroDeNegocio(
    'REGRA',
    'LANCAMENTO_INCOMPATIVEL',
    'Escolha um lançamento deste cartão, desta fatura e do mesmo tipo.',
  );

/** RNF-08: extrações de PDF simultâneas no limite e a espera passou do prazo (429). */
export const extracoesOcupadas = () =>
  new ErroDeNegocio('LIMITE', 'MUITAS_REQUISICOES', 'Muitas requisições. Tente de novo em instantes.');
