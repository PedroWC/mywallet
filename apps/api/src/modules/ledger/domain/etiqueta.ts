import { MAX_ETIQUETAS_POR_LANCAMENTO, MAX_ETIQUETAS_POR_USUARIO } from '@extrato/shared';
import {
  type Centavos,
  ErroDeNegocio,
  falha,
  naoEncontrado,
  normalizarEstabelecimento,
  ok,
  type Result,
} from '../../../shared-kernel';

/** Etiqueta (#8): cadastro do usuário que marca um evento que atravessa categorias e meses. */
export interface EtiquetaVisao {
  id: number;
  nome: string;
}

export interface EtiquetaResumo extends EtiquetaVisao {
  quantidade: number;
  /** DESPESA − ESTORNO dos lançamentos etiquetados, valor inteiro (RN-ETQ-03). */
  total: Centavos;
}

export const etiquetaNomeRepetido = () =>
  new ErroDeNegocio('CONFLITO', 'ETIQUETA_NOME_REPETIDO', 'Já existe uma etiqueta com esse nome.', {
    erros: [{ campo: 'nome', mensagem: 'Já existe uma etiqueta com esse nome.' }],
  });

export const etiquetaLimite = (mensagem: string, campo: string) =>
  new ErroDeNegocio('REGRA', 'ETIQUETA_LIMITE', mensagem, { erros: [{ campo, mensagem }] });

/** RN-LAN-11: a comparação ignora caixa, acento e espaços repetidos. */
export const normalizarNomeEtiqueta = (nome: string): string => normalizarEstabelecimento(nome);

/** O nome só com símbolos ("-", "?") normaliza para vazio e não serve de etiqueta. */
export function nomeValido(nome: string): Result<string> {
  const limpo = nome.trim().replace(/\s+/g, ' ');
  if (normalizarNomeEtiqueta(limpo) === '') {
    return falha(
      new ErroDeNegocio('VALIDACAO', 'ENTRADA_INVALIDA', 'Dados inválidos.', {
        erros: [{ campo: 'nome', mensagem: 'Informe o nome da etiqueta.' }],
      }),
    );
  }
  return ok(limpo);
}

/** RN-ETQ-01: até 200 etiquetas por usuário. */
export function podeCriarMais(quantidadeAtual: number): Result<void> {
  return quantidadeAtual >= MAX_ETIQUETAS_POR_USUARIO
    ? falha(etiquetaLimite(`Limite de ${MAX_ETIQUETAS_POR_USUARIO} etiquetas atingido.`, 'nome'))
    : ok(undefined);
}

/** RN-ETQ-02: de 0 a 10 etiquetas por lançamento. */
export function validarQuantidadePorLancamento(ids: readonly number[]): Result<void> {
  return ids.length > MAX_ETIQUETAS_POR_LANCAMENTO
    ? falha(
        etiquetaLimite(`No máximo ${MAX_ETIQUETAS_POR_LANCAMENTO} etiquetas por lançamento.`, 'etiquetaIds'),
      )
    : ok(undefined);
}

/** RN-ISO-02: etiqueta que não é do usuário responde 404, igual à inexistente. */
export function todasExistem(pedidas: readonly number[], existentes: readonly number[]): Result<void> {
  const tem = new Set(existentes);
  return pedidas.every((id) => tem.has(id)) ? ok(undefined) : falha(naoEncontrado());
}
