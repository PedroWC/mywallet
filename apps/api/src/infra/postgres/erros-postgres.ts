type ErroPg = { code?: unknown; constraint?: unknown };

function codigo(e: unknown): unknown {
  return typeof e === 'object' && e !== null ? (e as ErroPg).code : undefined;
}

/** SQLSTATE 23505: violação de unicidade. */
export function ehViolacaoUnica(e: unknown): boolean {
  return codigo(e) === '23505';
}

/** Violação de unicidade de um índice/constraint específico (o PostgreSQL traz o nome), sem diferenciar caixa. */
export function ehViolacaoDoIndice(e: unknown, nome: string): boolean {
  if (!ehViolacaoUnica(e)) return false;
  const constraint = (e as ErroPg).constraint;
  return typeof constraint === 'string' && constraint.toLowerCase() === nome.toLowerCase();
}

/** SQLSTATE 23503: há registro filho (vínculo que impede a exclusão) ou pai inexistente. */
export function ehFilhoExistente(e: unknown): boolean {
  return codigo(e) === '23503';
}

/** Classe SQLSTATE 23 (check, not null, FK, unicidade): regra do banco que o domínio deixou passar. */
export function ehViolacaoDeIntegridade(e: unknown): boolean {
  const c = codigo(e);
  return typeof c === 'string' && c.startsWith('23');
}
