import { gerarPlanilhaSintetica } from './planilha-sintetica';

export const CABECALHO = ['Data', 'Estabelecimento', 'Valor', 'Proprietário', 'Categoria', 'isPg', 'Obs'];

/**
 * Planilha inventada (HU-25): aba "Novembro26" com 9 linhas de dados + 1 "R$ -", aba
 * "Dezembro26" com 1 linha e a aba "Resumo" (ignorada). Proprietários: C6, Mãe e S.
 * Com o mapa completo (C6 e Mãe mapeados, S ignorado): lidas 10, aImportar 8, ignoradas 2
 * ("R$ -" e S), pendências 0, ambíguas 1.
 */
export function abasDaFixture(): { nome: string; linhas: unknown[][] }[] {
  return [
    {
      nome: 'Novembro26',
      linhas: [
        ['Extrato de novembro'],
        CABECALHO,
        ['06/11/2026', 'Comper', 45.9, 'C6', 'Mercado', 'pg', null],
        ['05/11/2026', 'Salário', -5000, 'C6', null, null, null],
        ['07/11/2026', 'Cashback C6', -12.5, 'C6', null, null, null],
        ['08/11/2026', 'Restaurante Sabor', 80, 'C6', 'Restaurantes', null, 'Tirado da reserva'],
        ['15/11/2026', 'Loja Depois do Fechamento', 100, 'C6', 'Categoria Que Não Existe', null, null],
        ['09/11/2026', 'Farmácia Mãe', 30, 'Mãe', 'Mercado', null, null],
        ['10/11/2026', 'Banca Ignorada', 20, 'S', null, null, null],
        ['10/11/2026', 'Linha Sem Valor', 'R$ -', 'C6', null, null, null],
        ['11/11/2026', 'Ajuste Misterioso', -10, 'C6', null, null, null],
      ],
    },
    {
      nome: 'Dezembro26',
      linhas: [CABECALHO, ['02/12/2026', 'Padaria Mãe', 15, 'Mãe', null, null, null]],
    },
    { nome: 'Resumo', linhas: [['Total', 1234]] },
  ];
}

export function planilhaDaFixture(): Promise<Uint8Array> {
  return gerarPlanilhaSintetica(abasDaFixture());
}

export type ItemMapa = {
  valor: string;
  meioPagamentoId: number | null;
  responsavelId: number | null;
  ignorar?: boolean;
};

/** Multipart com `arquivo` e, se dado, `mapeamento` em JSON. */
export function formularioDaPlanilha(
  bytes: Uint8Array | Blob,
  mapa?: ItemMapa[] | string,
  nome = 'extrato_cartao.xlsx',
): FormData {
  const f = new FormData();
  f.append('arquivo', bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart]), nome);
  if (mapa !== undefined) {
    f.append('mapeamento', typeof mapa === 'string' ? mapa : JSON.stringify({ proprietarios: mapa }));
  }
  return f;
}

/** ZIP mínimo válido (um arquivo, sem compressão) que não é planilha. */
export function zipMinimo(nome: string, conteudo: string): Uint8Array {
  const n = new TextEncoder().encode(nome);
  const d = new TextEncoder().encode(conteudo);
  const crc = Bun.hash.crc32(d);
  const local = new DataView(new ArrayBuffer(30));
  local.setUint32(0, 0x04034b50, true);
  local.setUint16(4, 20, true);
  local.setUint32(14, crc, true);
  local.setUint32(18, d.length, true);
  local.setUint32(22, d.length, true);
  local.setUint16(26, n.length, true);
  const central = new DataView(new ArrayBuffer(46));
  central.setUint32(0, 0x02014b50, true);
  central.setUint16(4, 20, true);
  central.setUint16(6, 20, true);
  central.setUint32(16, crc, true);
  central.setUint32(20, d.length, true);
  central.setUint32(24, d.length, true);
  central.setUint16(28, n.length, true);
  const inicioCentral = 30 + n.length + d.length;
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, 1, true);
  fim.setUint16(10, 1, true);
  fim.setUint32(12, 46 + n.length, true);
  fim.setUint32(16, inicioCentral, true);
  const partes = [
    new Uint8Array(local.buffer),
    n,
    d,
    new Uint8Array(central.buffer),
    n,
    new Uint8Array(fim.buffer),
  ];
  const total = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of partes) {
    total.set(p, i);
    i += p.length;
  }
  return total;
}

/**
 * ZIP sintético (método "stored") com várias entradas; `tamanhoDeclarado` falsifica o tamanho
 * descompactado no diretório central (zip-bomb, revisão final #4) sem gerar os bytes.
 */
export function zipSintetico(
  entradas: { nome: string; conteudo?: string; tamanhoDeclarado?: number }[],
): Uint8Array {
  const enc = new TextEncoder();
  const locais: Uint8Array[] = [];
  const centrais: Uint8Array[] = [];
  let deslocamento = 0;
  for (const e of entradas) {
    const n = enc.encode(e.nome);
    const d = enc.encode(e.conteudo ?? '');
    const crc = Bun.hash.crc32(d);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, d.length, true);
    local.setUint32(22, d.length, true);
    local.setUint16(26, n.length, true);
    locais.push(new Uint8Array(local.buffer), n, d);
    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(4, 20, true);
    central.setUint16(6, 20, true);
    central.setUint32(16, crc, true);
    central.setUint32(20, d.length, true);
    central.setUint32(24, e.tamanhoDeclarado ?? d.length, true);
    central.setUint16(28, n.length, true);
    central.setUint32(42, deslocamento, true);
    centrais.push(new Uint8Array(central.buffer), n);
    deslocamento += 30 + n.length + d.length;
  }
  const tamanhoCentral = centrais.reduce((s, p) => s + p.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, Math.min(entradas.length, 0xffff), true);
  fim.setUint16(10, Math.min(entradas.length, 0xffff), true);
  fim.setUint32(12, tamanhoCentral, true);
  fim.setUint32(16, deslocamento, true);
  const partes = [...locais, ...centrais, new Uint8Array(fim.buffer)];
  const total = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of partes) {
    total.set(p, i);
    i += p.length;
  }
  return total;
}
