function numero(e: unknown): number | undefined {
  return (e as { errorNum?: number } | null)?.errorNum;
}

/** ORA-00001: violação de unicidade. */
export function ehViolacaoUnica(e: unknown): boolean {
  return numero(e) === 1;
}

/**
 * ORA-00001 de um índice/constraint específico (o Oracle cita o nome na mensagem), sem diferenciar caixa.
 * Os erros de `executeMany(..., { batchErrors: true })` no modo Thin não trazem `errorNum`: o código
 * vem só no início da mensagem ("ORA-00001: ...").
 */
export function ehViolacaoDoIndice(e: unknown, nome: string): boolean {
  const msg = String((e as { message?: unknown } | null)?.message ?? '');
  const num = numero(e);
  const ehUnica = num === undefined ? msg.startsWith('ORA-00001:') : num === 1;
  return ehUnica && msg.toUpperCase().includes(nome.toUpperCase());
}

/** ORA-02292: registro filho encontrado (há vínculo que impede a exclusão). */
export function ehFilhoExistente(e: unknown): boolean {
  return numero(e) === 2292;
}

/** ORA-08177: a transação SERIALIZABLE não pôde gravar sobre um bloco alterado depois do seu início. */
export function ehFalhaDeSerializacao(e: unknown): boolean {
  return numero(e) === 8177;
}
