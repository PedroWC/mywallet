import { describe, expect, test } from 'bun:test';
import { mapeamentoPlanilhaSchema } from '@extrato/shared';
import { Competencia } from '../../../shared-kernel';
import type { ConsultaCadastros } from '../../registry/application/consulta-cadastros';
import type { LinhaInterpretada } from '../domain';
import { aplicarMapeamento, validarMapeamento } from './mapeamento';
import { temAssinaturaZip } from './previa-planilha';

const linha = (proprietario: string, n: number): LinhaInterpretada => ({
  aba: 'Novembro26',
  competencia: Competencia.de(2026, 11),
  linha: n,
  data: '2026-11-06',
  estabelecimento: 'Loja',
  valor: 100,
  tipo: 'DESPESA',
  proprietario,
  categoriaId: null,
  conferido: false,
  pagoComReserva: false,
  observacao: null,
  textoChave: `k${n}`,
});

const mapa = (proprietarios: unknown[]) => mapeamentoPlanilhaSchema.parse({ proprietarios });

describe('aplicarMapeamento (RN-IMP-02)', () => {
  test('mapeado → a importar; ignorar → ignorada; sem mapa, sem meio ou sem responsável → pendência', () => {
    const r = aplicarMapeamento(
      [linha('C6', 1), linha('S', 2), linha('Mãe', 3), linha('Nubank', 4), linha('Pai', 5)],
      mapa([
        { valor: 'C6', meioPagamentoId: 1, responsavelId: 2 },
        { valor: 'S', meioPagamentoId: null, responsavelId: null, ignorar: true },
        { valor: 'Mãe', meioPagamentoId: 1, responsavelId: null },
        { valor: 'Pai', meioPagamentoId: null, responsavelId: 3 },
      ]),
    );
    expect(r.aImportar.map((l) => [l.linha, l.meioPagamentoId, l.responsavelId])).toEqual([[1, 1, 2]]);
    expect(r.ignoradasPorMapa).toBe(1);
    expect(r.pendencias.map((l) => l.linha)).toEqual([3, 4, 5]);
  });
});

function cadastros(meios: Record<number, boolean>, resps: Record<number, boolean>): ConsultaCadastros {
  return {
    meio: async (id: number) =>
      id in meios ? { id, nome: 'm', tipo: 'PIX', diaFechamento: null, ativo: meios[id] as boolean } : null,
    responsavel: async (id: number) =>
      id in resps ? { id, nome: 'r', titular: false, ativo: resps[id] as boolean } : null,
  } as unknown as ConsultaCadastros;
}

describe('validarMapeamento (RN-ISO-02, RN-CAD-05)', () => {
  const m = (meio: number, resp: number) =>
    mapa([{ valor: 'C6', meioPagamentoId: meio, responsavelId: resp }]);

  test('referências próprias e ativas passam; itens ignorados não são conferidos', async () => {
    expect((await validarMapeamento(cadastros({ 1: true }, { 2: true }), m(1, 2))).ok).toBe(true);
    const ignorado = mapa([{ valor: 'S', meioPagamentoId: 99, responsavelId: 99, ignorar: true }]);
    expect((await validarMapeamento(cadastros({}, {}), ignorado)).ok).toBe(true);
  });

  test('alheio/inexistente → RECURSO_NAO_ENCONTRADO; inativo → CADASTRO_INATIVO', async () => {
    const semMeio = await validarMapeamento(cadastros({}, { 2: true }), m(1, 2));
    const semResp = await validarMapeamento(cadastros({ 1: true }, {}), m(1, 2));
    const inativo = await validarMapeamento(cadastros({ 1: true }, { 2: false }), m(1, 2));
    expect(!semMeio.ok && semMeio.erro.code).toBe('RECURSO_NAO_ENCONTRADO');
    expect(!semResp.ok && semResp.erro.code).toBe('RECURSO_NAO_ENCONTRADO');
    expect(!inativo.ok && inativo.erro.code).toBe('CADASTRO_INATIVO');
  });
});

test('temAssinaturaZip: só PK\\x03\\x04', () => {
  expect(temAssinaturaZip(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0]))).toBe(true);
  expect(temAssinaturaZip(new TextEncoder().encode('PK texto'))).toBe(false);
  expect(temAssinaturaZip(new Uint8Array([]))).toBe(false);
});
