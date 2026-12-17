// Gera ícones PNG de cor sólida sem dependências: bun scripts/gerar-icones.ts
import { deflateSync } from 'node:zlib';

const crcTabela = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of buf) c = (crcTabela[(c ^ b) & 0xff] as number) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function bloco(tipo: string, dados: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + dados.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, dados.length);
  out.set(new TextEncoder().encode(tipo), 4);
  out.set(dados, 8);
  dv.setUint32(8 + dados.length, crc32(out.subarray(4, 8 + dados.length)));
  return out;
}

function png(tamanho: number, [r, g, b]: [number, number, number]): Uint8Array {
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, tamanho);
  dv.setUint32(4, tamanho);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const linha = new Uint8Array(1 + tamanho * 3);
  for (let x = 0; x < tamanho; x++) linha.set([r, g, b], 1 + x * 3);
  const bruto = new Uint8Array(linha.length * tamanho);
  for (let y = 0; y < tamanho; y++) bruto.set(linha, y * linha.length);
  const partes = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco('IHDR', ihdr),
    bloco('IDAT', deflateSync(bruto)),
    bloco('IEND', new Uint8Array()),
  ];
  return Buffer.concat(partes);
}

for (const t of [192, 512]) {
  await Bun.write(new URL(`../public/icons/icon-${t}.png`, import.meta.url), png(t, [0x5b, 0x4b, 0xdb]));
}
