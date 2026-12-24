/** O que o `identity` precisa da cobrança, na conexão da própria transação. */
export interface CobrancaDaConta<Cx> {
  /** RN-TES-01: põe a conta recém-criada no teste, se houver um configurado. Sem teste, não faz nada. */
  iniciarTeste(cx: Cx, usuarioId: number, agora: Date): Promise<void>;
  /** Há assinatura no cartão que renova sozinha? */
  renovaSozinho(cx: Cx, usuarioId: number): Promise<boolean>;
  /** Conta bloqueada não segue sendo cobrada: encerra a assinatura do cartão. `false` = não havia. */
  encerrarRenovacao(cx: Cx, usuarioId: number, agora: Date): Promise<boolean>;
}
