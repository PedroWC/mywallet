import {
  type Centavos,
  type Competencia,
  type DataCivil,
  ehDataCivil,
  normalizarEstabelecimento,
  parseValorBRL,
} from '../../../../shared-kernel';
import type { CategoriaItem } from '../fatura';

const VALOR_ESTRITO = /^\d{1,3}(?:\.\d{3})*,\d{2}$|^\d+,\d{2}$/;

/** Texto de valor BRL → centavos com sinal (`12,50-` e `-R$ 12,50` são negativos). Sem float. */
export function lerValorBRL(s: string): Centavos | null {
  const t = s.replace(/[\u2212\u2013\u2014]/g, '-').trim();
  const negativo = t.includes('-');
  const numero = t.replace(/R\$/g, '').replace(/-/g, '').replace(/\s+/g, '');
  if (!VALOR_ESTRITO.test(numero)) return null;
  const c = parseValorBRL(numero);
  if (c === null) return null;
  return negativo ? -c : c;
}

const DATA = /^(\d{2})\/(\d{2})(?:\/(\d{2}|\d{4}))?$/;

/** `dd/mm[/aa[aa]]` → data civil; sem ano, mês maior que o da competência vale o ano anterior (RN-FAT-04). */
export function inferirData(dataTexto: string, competencia: Competencia): DataCivil | null {
  const m = DATA.exec(dataTexto.trim());
  if (!m) return null;
  const dia = m[1] as string;
  const mes = m[2] as string;
  let ano: number;
  if (m[3] === undefined) {
    ano = Number(mes) > competencia.mes ? competencia.ano - 1 : competencia.ano;
  } else {
    ano = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  }
  const iso = `${String(ano).padStart(4, '0')}-${mes}-${dia}`;
  return ehDataCivil(iso) ? iso : null;
}

/**
 * RN-FAT-13, sobre a descrição normalizada. PAGAMENTO só com valor ≤ 0 (ou "saldo anterior"): uma
 * compra com "PGTO"/"PAGAMENTO" no nome segue para a conferência. Todo crédito que não é pagamento é
 * ESTORNO (RN-LAN-01/02), mesmo com "anuidade", "IOF" ou "juros" no texto; o rótulo fica só na descrição.
 */
export function categorizar(descricao: string, valor: Centavos): CategoriaItem {
  const n = normalizarEstabelecimento(descricao);
  if (/saldo anterior/.test(n) || (valor <= 0 && /\b(pagamento|pgto)\b/.test(n))) return 'PAGAMENTO';
  if (valor < 0) return 'ESTORNO';
  if (/juros|multa|\biof\b|encargo/.test(n)) return 'ENCARGO';
  if (/anuidade/.test(n)) return 'ANUIDADE';
  return 'COMPRA';
}
