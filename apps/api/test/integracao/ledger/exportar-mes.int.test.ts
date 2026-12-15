import { describe, expect, test } from 'bun:test';
import { montarLedger } from '../../support/ledger-http';
import { errosDoApp, marcaDeErros } from '../../support/usuarios';

type Ledger = Awaited<ReturnType<typeof montarLedger>>;

const BOM = '﻿';
const CABECALHO =
  'Data;Competência;Tipo;Estabelecimento;Valor;Meio;Responsável;Categoria;Pago com a reserva;Conferido;Parcela;Observação';

async function lancar(l: Ledger, extra: Record<string, unknown>) {
  const r = await l.pedir('POST', '/lancamentos', {
    valor: 1000,
    data: '2026-12-10',
    meioPagamentoId: l.contaPropria,
    responsavelId: l.titular,
    ...extra,
  });
  expect(r.status).toBe(201);
}

async function montar() {
  const l = await montarLedger();
  await lancar(l, { estabelecimento: '=HYPERLINK("x")', valor: 4590, data: '2026-12-05' });
  await lancar(l, { estabelecimento: 'Pão; café', valor: 1000, data: '2026-12-06', categoriaId: l.mercado });
  await lancar(l, { estabelecimento: 'Açaí "top"', valor: 1500, data: '2026-12-07' });
  await lancar(l, { tipo: 'ESTORNO', estabelecimento: 'Loja', valor: 2000, data: '2026-12-08' });
  await lancar(l, { estabelecimento: 'Outubro velho', valor: 999, data: '2026-11-20' });
  const p = await l.pedir('POST', '/parcelamentos', {
    estabelecimento: 'Geladeira',
    valorParcela: 11247,
    totalParcelas: 4,
    dataCompra: '2026-10-25',
    meioPagamentoId: l.credito,
    responsavelId: l.titular,
  });
  expect(p.status).toBe(201);
  return l;
}

describe('CSV do mês (RF-REL-02)', () => {
  test('conteúdo, escape, cabeçalhos HTTP e competência fora', async () => {
    const l = await montar();
    const res = await l.pedir('GET', '/lancamentos/exportar?competencia=2026-12');
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="lancamentos-2026-12.csv"');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    const texto = await res.text();
    expect(texto.startsWith(`${BOM}${CABECALHO}\r\n`)).toBe(true);
    expect(texto).toContain(`05/12/2026;12/2026;Despesa;"'=HYPERLINK(""x"")";45,90;Conta própria`);
    expect(texto).toContain('"Pão; café";10,00');
    expect(texto).toContain('"Açaí ""top""";15,00');
    expect(texto).toContain('08/12/2026;12/2026;Estorno;Loja;20,00;');
    expect(texto).toContain(';Mercado;Não;Não;;');
    expect(texto).not.toContain('Outubro velho');
    const linhas = texto.slice(1).split('\r\n');
    expect(linhas.length).toBe(1 + 4 + 1 + 1); // cabeçalho, 4 de dezembro, 1 parcela, CRLF final
  });

  test('parcela n/N na competência da parcela', async () => {
    const l = await montar();
    const res = await l.pedir('GET', '/lancamentos/exportar?competencia=2026-12');
    const linha = (await res.text()).split('\r\n').find((x) => x.includes('Geladeira'));
    expect(linha).toBeDefined();
    expect(linha).toMatch(/;\d\/4;/);
  });

  test('competência inválida: 400', async () => {
    const l = await montarLedger();
    const antes = marcaDeErros();
    const res = await l.pedir('GET', '/lancamentos/exportar?competencia=2026-13');
    expect(res.status).toBe(400);
    expect(errosDoApp(antes)).toBe('');
  });

  test('RN-ISO: outro usuário recebe só o cabeçalho (controle positivo: o de A tem linhas)', async () => {
    const l = await montar();
    const b = await l.novoUsuario('Bruno CSV');
    const deA = await (await l.pedir('GET', '/lancamentos/exportar?competencia=2026-12')).text();
    expect(deA).toContain('Pão');
    const deB = await (await b.pedir('GET', '/lancamentos/exportar?competencia=2026-12')).text();
    expect(deB).toBe(`${BOM}${CABECALHO}\r\n`);
  });
});
