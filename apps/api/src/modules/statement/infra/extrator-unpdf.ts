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

/** Itens agrupados por y arredondado (de cima para baixo) e, em cada linha, por x. */
function linhasDaPagina(itens: ItemTexto[]): string[] {
  const porY = new Map<number, ItemTexto[]>();
  for (const it of itens) {
    const y = Math.round(it.y);
    const linha = porY.get(y);
    if (linha) linha.push(it);
    else porY.set(y, [it]);
  }
  return [...porY.entries()]
    .sort(([a], [b]) => b - a)
    .map(([, l]) =>
      l
        .sort((a, b) => a.x - b.x)
        .map((i) => i.str)
        .join(' ')
        .trim(),
    )
    .filter((l) => l.length > 0);
}

async function lerTexto(doc: Documento): Promise<string> {
  const linhas: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n);
    const conteudo = await pagina.getTextContent();
    const itens: ItemTexto[] = [];
    for (const it of conteudo.items) {
      if (!('str' in it) || it.str.length === 0) continue;
      itens.push({ str: it.str, x: Number(it.transform[4]), y: Number(it.transform[5]) });
    }
    linhas.push(...linhasDaPagina(itens));
  }
  return linhas.join('\n');
}

/** Lê o PDF só em memória com `unpdf` (pdf.js); bytes e texto nunca vão para log (D-06, RNF-09). */
export class ExtratorUnpdf implements ExtratorTextoPdf {
  async extrair(bytes: Uint8Array, senha?: string): Promise<Result<string>> {
    if (bytes.byteLength > TAMANHO_MAXIMO_PDF) return falha(pdfGrandeDemais());
    if (!temAssinatura(bytes)) return falha(pdfInvalido());
    let doc: Documento | null = null;
    try {
      // `slice()`: o pdf.js transfere/neutraliza o buffer recebido.
      // `verbosity: 0`: só erros do pdf.js no console (nada do conteúdo em avisos).
      doc = await getDocumentProxy(bytes.slice(), {
        verbosity: 0,
        ...(senha === undefined ? {} : { password: senha }),
      });
      if (doc.numPages > PAGINAS_MAXIMAS_PDF) return falha(pdfGrandeDemais());
      return ok(await lerTexto(doc));
    } catch (e) {
      return erroDeSenha(e) ?? falha(pdfInvalido());
    } finally {
      // Em falha de abertura o próprio `getDocumentProxy` destrói a tarefa.
      await doc?.loadingTask.destroy().catch(() => undefined);
    }
  }
}
