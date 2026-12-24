import { ErroDeNegocio } from '../../../shared-kernel';
import type { CondicaoDeVenda } from './condicoes-de-venda';

/** D-13, RN-COB-01: `faltas` diz o que falta. */
export const vendaIndisponivel = (faltas: readonly CondicaoDeVenda[]) =>
  new ErroDeNegocio('REGRA', 'VENDA_INDISPONIVEL', 'A contratação de planos não está disponível agora.', {
    faltas,
  });

export type MotivoDaRecusa =
  | 'CONTA_RESTRITA'
  | 'PLANO_SEM_LIMITE'
  | 'OUTRO_PLANO_PAGO'
  | 'PERIODO_AINDA_PAGO'
  | 'PLANO_NAO_PAGO';

const MENSAGEM_DA_RECUSA: Record<MotivoDaRecusa, string> = {
  CONTA_RESTRITA: 'Esta conta está com o acesso restrito. Fale com o suporte antes de contratar um plano.',
  PLANO_SEM_LIMITE: 'Esta conta já tem um plano sem limites. Não há o que contratar.',
  OUTRO_PLANO_PAGO: 'Esta conta já tem outro plano pago em vigor.',
  PERIODO_AINDA_PAGO: 'Seu plano já está pago. A renovação abre 10 dias antes do vencimento.',
  PLANO_NAO_PAGO: 'O plano padrão não recebe pagamento.',
};

export const contratacaoRecusada = (motivo: MotivoDaRecusa) =>
  new ErroDeNegocio('REGRA', 'CONTRATACAO_RECUSADA', MENSAGEM_DA_RECUSA[motivo], { motivo });

export const assinaturaJaAtiva = () =>
  new ErroDeNegocio(
    'CONFLITO',
    'ASSINATURA_JA_ATIVA',
    'Você já tem uma assinatura no cartão, que renova sozinha.',
  );

/** Mesmo código da API de `identity` (RN-TER-02, RN-COB-08). */
export const aceiteObrigatorio = () =>
  new ErroDeNegocio(
    'REGRA',
    'ACEITE_OBRIGATORIO',
    'É preciso aceitar a versão atual dos termos de uso e da política de privacidade.',
  );

export const gatewayIndisponivel = () =>
  new ErroDeNegocio(
    'INDISPONIVEL',
    'GATEWAY_INDISPONIVEL',
    'Não conseguimos falar com o Mercado Pago agora. Nada foi cobrado. Tente de novo em instantes.',
  );

export const emailPagadorObrigatorio = () => {
  const mensagem = 'Informe o e-mail da sua conta no Mercado Pago.';
  return new ErroDeNegocio('VALIDACAO', 'ENTRADA_INVALIDA', 'Dados inválidos.', {
    erros: [{ campo: 'emailPagador', mensagem }],
  });
};

export const desistenciaForaDoPrazo = (motivo: 'PRAZO' | 'PAGAMENTO_MANUAL' | 'SEM_PAGAMENTO') =>
  new ErroDeNegocio(
    'REGRA',
    'DESISTENCIA_FORA_DO_PRAZO',
    motivo === 'PAGAMENTO_MANUAL'
      ? 'Este pagamento foi registrado pelo suporte. Peça a devolução a quem o recebeu.'
      : 'A desistência com devolução vale até 7 dias depois do primeiro pagamento.',
    { motivo },
  );

/** Uma só mensagem para todos os casos: não revela se o código existe (RN-TES-02). */
export const cupomInvalido = () =>
  new ErroDeNegocio('REGRA', 'CUPOM_INVALIDO', 'Este cupom não existe, venceu ou não vale para a sua conta.');

export const cupomRepetido = () =>
  new ErroDeNegocio('CONFLITO', 'CUPOM_JA_EXISTE', 'Já existe um cupom com este código.');

export const planoInexistente = () =>
  new ErroDeNegocio('NAO_ENCONTRADO', 'PLANO_INEXISTENTE', 'Plano não encontrado.');

export const chaveInvalida = () =>
  new ErroDeNegocio('VALIDACAO', 'IDEMPOTENCIA_CHAVE_INVALIDA', 'Idempotency-Key inválida.');

export const chaveReutilizada = () =>
  new ErroDeNegocio(
    'CONFLITO',
    'IDEMPOTENCIA_CONFLITO',
    'Esta Idempotency-Key já foi usada com outros dados.',
  );

export const planoDeTesteInvalido = () =>
  new ErroDeNegocio(
    'REGRA',
    'PLANO_DE_TESTE_INVALIDO',
    'O plano do teste precisa estar ativo e não pode ser o plano padrão.',
  );
