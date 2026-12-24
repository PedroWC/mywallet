/** Contador de janela fixa por chave (E2, ADR-19). A chave tem a forma `<prefixo>:<valor>`. */
export interface ContadorDeTaxa {
  /** Soma 1 à janela corrente da chave (abre outra se venceu) e devolve o total e quanto falta para ela acabar. */
  somar(chave: string, janelaMs: number, agora: number): Promise<{ total: number; restanteMs: number }>;
}
