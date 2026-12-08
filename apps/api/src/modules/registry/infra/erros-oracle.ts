function numero(e: unknown): number | undefined {
  return (e as { errorNum?: number } | null)?.errorNum;
}

/** ORA-00001: violação de unicidade. */
export function ehViolacaoUnica(e: unknown): boolean {
  return numero(e) === 1;
}

/** ORA-02292: registro filho encontrado (há vínculo que impede a exclusão). */
export function ehFilhoExistente(e: unknown): boolean {
  return numero(e) === 2292;
}
