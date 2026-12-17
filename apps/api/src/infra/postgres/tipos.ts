import { types } from 'pg';

const OID_INT8 = 20;
const OID_DATE = 1082;
const OID_JSON = 114;
const OID_JSONB = 3802;

const texto = (v: string): string => v;

function int8(v: string): number {
  const n = Number(v);
  // Sem o valor na mensagem: a exceção pode ir ao log (RNF-09).
  if (!Number.isSafeInteger(n)) throw new RangeError('Inteiro de 64 bits fora do intervalo seguro.');
  return n;
}

/**
 * Parsers do driver, por pool (sem estado global).
 * - `date` → texto `YYYY-MM-DD`: datas de negócio não passam por `Date`, que as deslocaria pelo fuso do processo (regra 9).
 * - `numeric` segue texto padrão do `pg`: o mapeador converte para centavos sem float (ADR-03).
 * - `int8` (COUNT, SUM de inteiros) → number, recusando valores acima do inteiro seguro.
 * - `json`/`jsonb` → texto, para o `JSON.parse` que os mapeadores já fazem.
 */
export const tiposDoDriver = {
  getTypeParser(oid: number, formato?: 'text' | 'binary') {
    if (oid === OID_DATE) return texto;
    if (oid === OID_INT8) return int8;
    if (oid === OID_JSON || oid === OID_JSONB) return texto;
    return types.getTypeParser(oid, formato as 'text');
  },
};
