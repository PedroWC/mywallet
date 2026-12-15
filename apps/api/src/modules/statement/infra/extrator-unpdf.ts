import { PAGINAS_MAXIMAS_PDF, TAMANHO_MAXIMO_PDF } from '@extrato/shared';
import { getDocumentProxy } from 'unpdf';
import { falha, ok, type Result } from '../../../shared-kernel';
import {
  type ExtratorTextoPdf,
  pdfComSenha,
  pdfGrandeDemais,
  pdfInvalido,
  senhaPdfIncorreta,
} from '../domain';

type Documento = Awaited<ReturnType<typeof getDocumentProxy>>;
/** Abre o documento (substituível em teste por um falso lento). */
export type AbrirDocumento = (bytes: Uint8Array, senha?: string) => Promise<Documento>;

export interface OpcoesExtrator {
  /** RNF-08: tempo máximo de abertura + leitura (padrão 20 s). */
  timeoutMs?: number;
  /** RNF-08: teto de caracteres extraídos (padrão 2.000.000). */
  maxCaracteres?: number;
  abrir?: AbrirDocumento;
}

const TIMEOUT_PADRAO_MS = 20_000;
const MAX_CARACTERES_PADRAO = 2_000_000;
/** Tolerância vertical para itens de uma mesma linha visual (subpixel/arredondamento). */
const TOLERANCIA_Y = 1;

/**
 * `verbosity: 0`: só erros do pdf.js no console (nada do conteúdo em avisos). `disableFontFace`: não
 * converte fontes embutidas (só o texto interessa). `isEvalSupported` não existe nesta versão do pdf.js.
 */
const abrirComUnpdf: AbrirDocumento = (bytes, senha) =>
  getDocumentProxy(bytes, {
    verbosity: 0,
    disableFontFace: true,
    ...(senha === undefined ? {} : { password: senha }),
  });

interface ItemTexto {
  readonly str: string;
  readonly x: number;
  readonly y: number;
}

const ASSINATURA = [0x25, 0x50, 0x44, 0x46, 0x2d]; // %PDF-
// PasswordResponses do pdf.js: 1 = senha necessária, 2 = senha incorreta.
const SENHA_NECESSARIA = 1;
const SENHA_INCORRETA = 2;

const temAssinatura = (b: Uint8Array) => ASSINATURA.every((c, i) => b[i] === c);

function erroDeSenha(e: unknown): Result<never> | null {
  if (!e || typeof e !== 'object') return null;
  const { name, code } = e as { name?: unknown; code?: unknown };
  if (name !== 'PasswordException') return null;
  if (code === SENHA_NECESSARIA) return falha(pdfComSenha());
  if (code === SENHA_INCORRETA) return falha(senhaPdfIncorreta());
  return null;
}

/**
 * Itens agrupados em linhas (de cima para baixo) com tolerância de ±1 no y em relação ao primeiro
 * item da linha e, em cada linha, ordenados por x.
 */
export function linhasDaPagina(itens: ItemTexto[]): string[] {
  const ordenados = [...itens].sort((a, b) => b.y - a.y);
  const linhas: { y: number; itens: ItemTexto[] }[] = [];
  for (const it of ordenados) {
    const atual = linhas.at(-1);
    if (atual && Math.abs(atual.y - it.y) <= TOLERANCIA_Y) atual.itens.push(it);
    else linhas.push({ y: it.y, itens: [it] });
  }
  return linhas
    .map((l) =>
      l.itens
        .sort((a, b) => a.x - b.x)
        .map((i) => i.str)
        .join(' ')
        .trim(),
    )
    .filter((l) => l.length > 0);
}

/** `null` quando o texto passa de `maxCaracteres` (para de ler na hora). */
async function lerTexto(doc: Documento, maxCaracteres: number): Promise<string | null> {
  const linhas: string[] = [];
  let total = 0;
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n);
    const conteudo = await pagina.getTextContent();
    const itens: ItemTexto[] = [];
    for (const it of conteudo.items) {
      if (!('str' in it) || it.str.length === 0) continue;
      itens.push({ str: it.str, x: Number(it.transform[4]), y: Number(it.transform[5]) });
    }
    for (const l of linhasDaPagina(itens)) {
      total += l.length + 1;
      if (total > maxCaracteres) return null;
      linhas.push(l);
    }
  }
  return linhas.join('\n');
}

const EXPIROU = Symbol('expirou');

/**
 * Lê o PDF só em memória com `unpdf` (pdf.js); bytes e texto nunca vão para log (D-06, RNF-09).
 * RNF-08: abertura + leitura limitadas a `timeoutMs` (ao estourar, o documento é destruído e a
 * resposta é `PDF_INVALIDO`) e o texto a `maxCaracteres` (`PDF_MUITO_GRANDE`).
 */
export class ExtratorUnpdf implements ExtratorTextoPdf {
  private readonly timeoutMs: number;
  private readonly maxCaracteres: number;
  private readonly abrir: AbrirDocumento;

  constructor(o: OpcoesExtrator = {}) {
    this.timeoutMs = o.timeoutMs ?? TIMEOUT_PADRAO_MS;
    this.maxCaracteres = o.maxCaracteres ?? MAX_CARACTERES_PADRAO;
    this.abrir = o.abrir ?? abrirComUnpdf;
  }

  async extrair(bytes: Uint8Array, senha?: string): Promise<Result<string>> {
    if (bytes.byteLength > TAMANHO_MAXIMO_PDF) return falha(pdfGrandeDemais());
    if (!temAssinatura(bytes)) return falha(pdfInvalido());
    let doc: Documento | null = null;
    let expirou = false;
    const destruir = (d: Documento | null) => d?.loadingTask.destroy().catch(() => undefined);
    const trabalho = (async (): Promise<Result<string>> => {
      // A ÚNICA cópia do buffer: o pdf.js transfere/neutraliza o que recebe, e o chamador (hash,
      // testes) continua com os bytes intactos. A rota não copia (lê o arquivo uma vez).
      const aberto = await this.abrir(bytes.slice(), senha);
      doc = aberto;
      // Abriu depois do prazo: ninguém mais espera; libera já.
      if (expirou) {
        await destruir(aberto);
        return falha(pdfInvalido());
      }
      if (aberto.numPages > PAGINAS_MAXIMAS_PDF) return falha(pdfGrandeDemais());
      const texto = await lerTexto(aberto, this.maxCaracteres);
      return texto === null ? falha(pdfGrandeDemais()) : ok(texto);
    })();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const prazo = new Promise<typeof EXPIROU>((resolve) => {
      timer = setTimeout(() => resolve(EXPIROU), this.timeoutMs);
    });
    try {
      const r = await Promise.race([trabalho, prazo]);
      if (r === EXPIROU) {
        expirou = true;
        // A leitura pendente rejeita ao destruir; o resultado já não importa.
        trabalho.catch(() => undefined);
        return falha(pdfInvalido());
      }
      return r;
    } catch (e) {
      return erroDeSenha(e) ?? falha(pdfInvalido());
    } finally {
      clearTimeout(timer);
      // Em falha de abertura o próprio `getDocumentProxy` destrói a tarefa.
      await destruir(doc);
    }
  }
}
