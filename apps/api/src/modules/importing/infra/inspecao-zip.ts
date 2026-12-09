import { type ErroDeNegocio, falha, ok, type Result } from '../../../shared-kernel';
import { planilhaGrandeDemais, planilhaInvalida } from '../domain';

/** Soma máxima dos tamanhos descompactados declarados no diretório central (zip-bomb). */
export const LIMITE_DESCOMPACTADO_ZIP = 50 * 1024 * 1024;
/** Um `.xlsx` real tem dezenas de partes; mais que isso não é uma planilha de orçamento. */
export const LIMITE_ENTRADAS_ZIP = 500;

const SIG_FIM = 0x06054b50;
const SIG_FIM_ZIP64 = 0x06064b50;
const SIG_LOCALIZADOR_ZIP64 = 0x07064b50;
const SIG_CENTRAL = 0x02014b50;
const TAM_FIM = 22;
const TAM_CENTRAL = 46;
const MAX_COMENTARIO = 0xffff;
const ID_EXTRA_ZIP64 = 0x0001;

/** Leitura little-endian com limites: fora do arquivo = ZIP malformado. */
class Leitor {
  private readonly dv: DataView;
  constructor(readonly bytes: Uint8Array) {
    this.dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  cabe(pos: number, n: number): boolean {
    return Number.isSafeInteger(pos) && pos >= 0 && pos + n <= this.bytes.byteLength;
  }
  u16(pos: number): number {
    return this.dv.getUint16(pos, true);
  }
  u32(pos: number): number {
    return this.dv.getUint32(pos, true);
  }
  /** u64 como número; acima de 2^53 vira `Infinity` (estoura qualquer limite). */
  u64(pos: number): number {
    const v = this.dv.getBigUint64(pos, true);
    return v > BigInt(Number.MAX_SAFE_INTEGER) ? Number.POSITIVE_INFINITY : Number(v);
  }
}

type Diretorio = { entradas: number; inicio: number; tamanho: number };

function acharFim(l: Leitor): number | null {
  const ultimo = l.bytes.byteLength - TAM_FIM;
  const primeiro = Math.max(0, ultimo - MAX_COMENTARIO);
  for (let p = ultimo; p >= primeiro; p--) {
    if (l.u32(p) === SIG_FIM && p + TAM_FIM + l.u16(p + 20) === l.bytes.byteLength) return p;
  }
  return null;
}

function lerDiretorio(l: Leitor, fim: number): Diretorio | null {
  let entradas = l.u16(fim + 10);
  let tamanho = l.u32(fim + 12);
  let inicio = l.u32(fim + 16);
  if (entradas === 0xffff || tamanho === 0xffffffff || inicio === 0xffffffff) {
    const loc = fim - 20;
    if (!l.cabe(loc, 20) || l.u32(loc) !== SIG_LOCALIZADOR_ZIP64) return null;
    const reg = l.u64(loc + 8);
    if (!l.cabe(reg, 56) || l.u32(reg) !== SIG_FIM_ZIP64) return null;
    entradas = l.u64(reg + 32);
    tamanho = l.u64(reg + 40);
    inicio = l.u64(reg + 48);
  }
  if (!l.cabe(inicio, tamanho)) return null;
  return { entradas, inicio, tamanho };
}

/** Tamanho descompactado da entrada; `0xFFFFFFFF` = o real está no campo extra ZIP64. */
function tamanhoDescompactado(l: Leitor, p: number, extra: number, fimExtra: number): number | null {
  const declarado = l.u32(p + 24);
  if (declarado !== 0xffffffff) return declarado;
  for (let q = extra; q + 4 <= fimExtra; ) {
    const id = l.u16(q);
    const n = l.u16(q + 2);
    if (id === ID_EXTRA_ZIP64) return q + 12 <= fimExtra ? l.u64(q + 4) : null;
    q += 4 + n;
  }
  return null;
}

/**
 * Revisão final #4 (zip-bomb): antes de descompactar, lê o fim do diretório central (EOCD) e as
 * entradas do diretório central, sem inflar nada. Recusa com `PLANILHA_MUITO_GRANDE` mais de
 * 500 entradas ou mais de 50 MB descompactados declarados; ZIP malformado é `PLANILHA_INVALIDA`.
 * Os tamanhos declarados podem ser falsificados: é uma mitigação parcial.
 */
export function inspecionarZip(bytes: Uint8Array): Result<void, ErroDeNegocio> {
  const l = new Leitor(bytes);
  if (bytes.byteLength < TAM_FIM) return falha(planilhaInvalida());
  const fim = acharFim(l);
  if (fim === null) return falha(planilhaInvalida());
  const dir = lerDiretorio(l, fim);
  if (dir === null) return falha(planilhaInvalida());
  if (dir.entradas > LIMITE_ENTRADAS_ZIP) return falha(planilhaGrandeDemais());

  const limite = dir.inicio + dir.tamanho;
  let p = dir.inicio;
  let soma = 0;
  let contadas = 0;
  while (p < limite) {
    if (!l.cabe(p, TAM_CENTRAL) || p + TAM_CENTRAL > limite || l.u32(p) !== SIG_CENTRAL) {
      return falha(planilhaInvalida());
    }
    const extra = p + TAM_CENTRAL + l.u16(p + 28);
    const fimExtra = extra + l.u16(p + 30);
    const proxima = fimExtra + l.u16(p + 32);
    if (proxima > limite) return falha(planilhaInvalida());
    const tamanho = tamanhoDescompactado(l, p, extra, fimExtra);
    if (tamanho === null) return falha(planilhaInvalida());
    contadas += 1;
    soma += tamanho;
    if (contadas > LIMITE_ENTRADAS_ZIP || soma > LIMITE_DESCOMPACTADO_ZIP)
      return falha(planilhaGrandeDemais());
    p = proxima;
  }
  if (contadas !== dir.entradas) return falha(planilhaInvalida());
  return ok(undefined);
}
