import { describe, expect, test } from 'bun:test';
import { gerarPdfSintetico, linhasDeFatura } from './pdf-sintetico';

const latin1 = (b: Uint8Array) => Buffer.from(b).toString('latin1');

describe('gerarPdfSintetico (fixture de HU-18)', () => {
  const pdf = gerarPdfSintetico({ paginas: [['Linha (um)', 'FARMÁCIA SÃO JOÃO'], ['b\\c']], idArquivo: 'x' });
  const s = latin1(pdf);

  test('começa com %PDF-1.4 e termina com %%EOF', () => {
    expect(s.startsWith('%PDF-1.4')).toBe(true);
    expect(s.trimEnd().endsWith('%%EOF')).toBe(true);
  });

  test('offsets da xref apontam para "N 0 obj"', () => {
    const inicioXref = Number(/startxref\s+(\d+)/.exec(s)?.[1]);
    expect(s.slice(inicioXref, inicioXref + 4)).toBe('xref');
    const cab = /xref\s+0 (\d+)\s+/.exec(s.slice(inicioXref));
    const n = Number(cab?.[1]);
    expect(n).toBeGreaterThan(3);
    const entradas = s.slice(inicioXref).match(/(\d{10}) 00000 n /g) ?? [];
    expect(entradas).toHaveLength(n - 1);
    entradas.forEach((e, i) => {
      const off = Number(e.slice(0, 10));
      expect(s.slice(off).startsWith(`${i + 1} 0 obj`)).toBe(true);
    });
  });

  test('escapa parênteses e barra invertida e codifica em Latin-1', () => {
    expect(s).toContain('(Linha \\(um\\)) Tj');
    expect(s).toContain('(b\\\\c) Tj');
    expect(s).toContain('(FARMÁCIA SÃO JOÃO) Tj');
  });

  test('mesmo conteúdo e idArquivo → bytes iguais; idArquivo padrão é aleatório', () => {
    const a = gerarPdfSintetico({ paginas: [['x']], idArquivo: 'id' });
    const b = gerarPdfSintetico({ paginas: [['x']], idArquivo: 'id' });
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    const c = gerarPdfSintetico({ paginas: [['x']] });
    const d = gerarPdfSintetico({ paginas: [['x']] });
    expect(Buffer.from(c).equals(Buffer.from(d))).toBe(false);
  });

  test('com senha: dicionário /Encrypt R2 e conteúdo cifrado', () => {
    const cifrado = latin1(gerarPdfSintetico({ paginas: [['SEGREDO VISIVEL']], senha: 's', idArquivo: 'x' }));
    expect(cifrado).toContain('/Encrypt');
    expect(cifrado).toContain('/R 2');
    expect(cifrado).toContain('/P -4');
    expect(cifrado).not.toContain('SEGREDO VISIVEL');
  });

  test('linhasDeFatura monta cabeçalho, itens e total', () => {
    const l = linhasDeFatura(['15/12 COMPER 45,90'], '45,90', { vencimento: '10/01/2027' });
    expect(l).toContain('15/12 COMPER 45,90');
    expect(l).toContain('Vencimento: 10/01/2027');
    expect(l.at(-1)).toBe('Total da fatura R$ 45,90');
  });
});
