import type { OrigemDaAssinatura, StatusAssinatura } from '../shared-kernel';
import type { Papel } from './contexto';

/** O que decide até quando vale o plano de uma conta (RN-COB-03). `fimEm` é resultado dos outros campos. */
export type VigenciaDaConta = {
  readonly planoId: number;
  readonly origem: OrigemDaAssinatura;
  readonly gratisAte: Date | null;
  readonly pagoAte: Date | null;
  readonly fimEm: Date | null;
  readonly planoAposFimId: number | null;
  readonly renovacaoCanceladaEm: Date | null;
  readonly testeUsadoEm: Date | null;
};

/**
 * Porta pela qual `billing` lê e grava a vigência. A tabela `assinatura` é do `identity`, que a implementa, uma
 * instância por conexão, para a mudança cair na mesma transação da cobrança.
 */
export interface VigenciaDaAssinatura {
  /**
   * Trava a conta e a assinatura, sempre nessa ordem (RN-COB-05), e devolve o estado gravado.
   * `null` = a conta não existe mais.
   */
  travar(
    usuarioId: number,
  ): Promise<{ vigencia: VigenciaDaConta; status: StatusAssinatura; papel: Papel } | null>;
  gravar(usuarioId: number, vigencia: VigenciaDaConta, agora: Date): Promise<void>;
  /** Contas ativas com prazo entre os dois instantes, para os avisos e o fim da carência. */
  comFimEntre(de: Date, ate: Date): Promise<{ usuarioId: number; vigencia: VigenciaDaConta }[]>;
  /** `null` = a conta não existe mais. */
  emailDaConta(usuarioId: number): Promise<string | null>;
}
