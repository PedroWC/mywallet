/**
 * Gerador de PDF SINTÉTICO para testes (nunca faturas reais no repositório).
 * Só `node:` — também importado pelo Playwright.
 *
 * PDF 1.4, Helvetica `/WinAnsiEncoding`, uma linha por `BT … Td (…) Tj ET` (x 50, y de 800 descendo 14).
 * Com `senha`: Standard Security Handler R2 (RC4 40 bits; PDF 1.7 §7.6.3, algoritmos 2, 3 e 4).
 */
import { createHash, randomBytes } from 'node:crypto';

const PADDING = Buffer.from('28BF4E5E4E758A4164004E56FFFA01082E2E00B6D0683E802F0CA9FE6453697A', 'hex');
const P = -4;

function rc4(chave: Uint8Array, dados: Uint8Array): Buffer {
  const s = Array.from({ length: 256 }, (_, i) => i);
  let j = 0;
  for (let i = 0; i < 256; i++) {
    j = (j + (s[i] as number) + (chave[i % chave.length] as number)) & 0xff;
    [s[i], s[j]] = [s[j] as number, s[i] as number];
  }
  const saida = Buffer.alloc(dados.length);
  let i = 0;
  j = 0;
  for (let k = 0; k < dados.length; k++) {
    i = (i + 1) & 0xff;
    j = (j + (s[i] as number)) & 0xff;
    [s[i], s[j]] = [s[j] as number, s[i] as number];
    saida[k] = (dados[k] as number) ^ (s[((s[i] as number) + (s[j] as number)) & 0xff] as number);
  }
  return saida;
}

const md5 = (...partes: Uint8Array[]) => {
  const h = createHash('md5');
  for (const p of partes) h.update(p);
  return h.digest();
};

const preencher = (senha: string) => Buffer.concat([Buffer.from(senha, 'latin1'), PADDING]).subarray(0, 32);

function int32le(n: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeInt32LE(n);
  return b;
}

interface Cifra {
  readonly o: Buffer;
  readonly u: Buffer;
  readonly chave: Buffer;
}

/** Algoritmos 3 (O), 2 (chave) e 4 (U), revisão 2, chave de 5 bytes; dono = usuário. */
function cifra(senha: string, id: Buffer): Cifra {
  const o = rc4(md5(preencher(senha)).subarray(0, 5), preencher(senha));
  const chave = md5(preencher(senha), o, int32le(P), id).subarray(0, 5);
  const u = rc4(chave, PADDING);
  return { o, u, chave };
}

function chaveDoObjeto(chave: Buffer, num: number): Buffer {
  const sufixo = Buffer.from([num & 0xff, (num >> 8) & 0xff, (num >> 16) & 0xff, 0, 0]);
  return md5(chave, sufixo).subarray(0, 10);
}

const escapar = (t: string) => t.replace(/[\\()]/g, (c) => `\\${c}`);

function conteudoDaPagina(linhas: string[]): Buffer {
  const ops = linhas.map((l, i) => `BT /F1 10 Tf 50 ${800 - 14 * i} Td (${escapar(l)}) Tj ET`);
  return Buffer.from(ops.join('\n'), 'latin1');
}

export interface OpcoesPdfSintetico {
  paginas: string[][];
  senha?: string;
  idArquivo?: string;
}

export function gerarPdfSintetico(o: OpcoesPdfSintetico): Uint8Array {
  const id = o.idArquivo === undefined ? randomBytes(16) : md5(Buffer.from(o.idArquivo, 'utf8'));
  const c = o.senha === undefined ? null : cifra(o.senha, id);
  const n = o.paginas.length;
  // 1 catálogo, 2 páginas, 3 fonte, depois (página, conteúdo) por página, e por último /Encrypt.
  const objetos: Buffer[] = [];
  const kids = o.paginas.map((_, i) => `${4 + 2 * i} 0 R`).join(' ');
  objetos.push(Buffer.from('<< /Type /Catalog /Pages 2 0 R >>', 'latin1'));
  objetos.push(Buffer.from(`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`, 'latin1'));
  objetos.push(
    Buffer.from(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      'latin1',
    ),
  );
  o.paginas.forEach((linhas, i) => {
    const numConteudo = 5 + 2 * i;
    objetos.push(
      Buffer.from(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${numConteudo} 0 R >>`,
        'latin1',
      ),
    );
    let stream = conteudoDaPagina(linhas);
    if (c) stream = rc4(chaveDoObjeto(c.chave, numConteudo), stream);
    objetos.push(
      Buffer.concat([
        Buffer.from(`<< /Length ${stream.length} >>\nstream\n`, 'latin1'),
        stream,
        Buffer.from('\nendstream', 'latin1'),
      ]),
    );
  });
  let numEncrypt: number | null = null;
  if (c) {
    objetos.push(
      Buffer.from(
        `<< /Filter /Standard /V 1 /R 2 /Length 40 /O <${c.o.toString('hex')}> /U <${c.u.toString('hex')}> /P ${P} >>`,
        'latin1',
      ),
    );
    numEncrypt = objetos.length;
  }

  const partes: Buffer[] = [Buffer.from('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
  let tamanho = partes[0]?.length ?? 0;
  const offsets: number[] = [];
  objetos.forEach((corpo, i) => {
    offsets.push(tamanho);
    const bloco = Buffer.concat([
      Buffer.from(`${i + 1} 0 obj\n`, 'latin1'),
      corpo,
      Buffer.from('\nendobj\n', 'latin1'),
    ]);
    partes.push(bloco);
    tamanho += bloco.length;
  });
  const total = objetos.length + 1;
  const xref = [
    'xref',
    `0 ${total}`,
    '0000000000 65535 f ',
    ...offsets.map((off) => `${String(off).padStart(10, '0')} 00000 n `),
  ].join('\n');
  const hex = id.toString('hex');
  const encrypt = numEncrypt === null ? '' : ` /Encrypt ${numEncrypt} 0 R`;
  const trailer = `trailer\n<< /Size ${total} /Root 1 0 R${encrypt} /ID [<${hex}> <${hex}>] >>\nstartxref\n${tamanho}\n%%EOF\n`;
  partes.push(Buffer.from(`${xref}\n${trailer}`, 'latin1'));
  return new Uint8Array(Buffer.concat(partes));
}

/** Cabeçalho + itens + `Total da fatura R$ {total}`, no formato do parser genérico. */
export function linhasDeFatura(itens: string[], total: string, extra?: { vencimento?: string }): string[] {
  return [
    'Fatura do cartão de crédito',
    ...(extra?.vencimento ? [`Vencimento: ${extra.vencimento}`] : []),
    'Lançamentos',
    ...itens,
    `Total da fatura R$ ${total}`,
  ];
}
