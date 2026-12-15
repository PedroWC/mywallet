import { describe, expect, test } from 'bun:test';
import type { CandidatoDaFatura } from '../../ledger/application/lancamento-gateway';
import type { FaturaItem } from '../domain';
import { casarItens } from './montar-conferencia';

const ctx = { toleranciaDias: 2, similaridadeMinima: 0.7 };

const item = (id: number, x: Partial<FaturaItem> = {}): FaturaItem => ({
  id,
  ordem: id,
  data: '2026-12-15',
  descricaoOriginal: 'COMPER',
  descricaoNormalizada: 'comper',
  valor: 4590,
  parcelaNumero: null,
  parcelaTotal: null,
  categoria: 'COMPRA',
  lancamentoId: null,
  status: 'PENDENTE',
  pontuacao: null,
  decisaoUsuario: false,
  nota: null,
  ...x,
});

const cand = (id: number, x: Partial<CandidatoDaFatura> = {}): CandidatoDaFatura => ({
  id,
  data: '2026-12-15',
  estabelecimento: 'Comper',
  valor: 4590,
  tipo: 'DESPESA',
  parcelamentoId: null,
  parcelaNumero: null,
  parcelaTotal: null,
  responsavelId: 1,
  responsavelNome: 'Titular',
  conferido: false,
  ...x,
});

describe('casarItens (RN-FAT-04/05/14)', () => {
  test('RN-FAT-05/14: item sem decisão casa e o lançamento vai para marcar', () => {
    const r = casarItens([item(1)], [cand(10)], ctx);
    expect(r.atualizacoes).toEqual([
      {
        id: 1,
        status: 'CONFERIDO',
        lancamentoId: 10,
        pontuacao: expect.any(Number),
        decisaoUsuario: false,
        nota: null,
      },
    ]);
    expect(r.marcar).toEqual([10]);
    expect(r.desmarcar).toEqual([]);
  });

  test('RN-FAT-04: lançamento reservado por item com decisão não é candidato; o item decidido não muda', () => {
    const decidido = item(1, { decisaoUsuario: true, status: 'CONFERIDO', lancamentoId: 10 });
    // Item 2 em outro dia (mesmo dia seria DUPLICADO do decidido, RN-FAT-10).
    const r = casarItens([decidido, item(2, { data: '2026-12-16' })], [cand(10)], ctx);
    expect(r.atualizacoes.map((a) => [a.id, a.status, a.lancamentoId])).toEqual([[2, 'SO_NA_FATURA', null]]);
    expect(r.marcar).toEqual([]);
    expect(r.desmarcar).toEqual([]);
  });

  test('item antes CONFERIDO sem decisão que deixa de casar entra em desmarcar', () => {
    const antes = item(1, { status: 'CONFERIDO', lancamentoId: 10, valor: 9999 });
    const r = casarItens([antes], [cand(10)], ctx);
    expect(r.atualizacoes[0]?.status).not.toBe('CONFERIDO');
    expect(r.desmarcar).toEqual([10]);
  });

  test('item que recasa com o mesmo lançamento não é desmarcado', () => {
    const antes = item(1, { status: 'CONFERIDO', lancamentoId: 10 });
    const r = casarItens([antes], [cand(10)], ctx);
    expect(r.marcar).toEqual([10]);
    expect(r.desmarcar).toEqual([]);
  });

  test('RN-FAT-10: A e B idênticos, A ignorado pelo usuário → ao reprocessar B continua DUPLICADO', () => {
    const a = item(1, { decisaoUsuario: true, status: 'IGNORADO' });
    const b = item(2, { status: 'DUPLICADO' });
    const r = casarItens([a, b], [cand(10)], ctx);
    expect(r.atualizacoes).toEqual([
      { id: 2, status: 'DUPLICADO', lancamentoId: null, pontuacao: null, decisaoUsuario: false, nota: null },
    ]);
  });

  test('RN-FAT-10: DESFAZER do duplicado (outros itens da fatura fora da lista) volta a DUPLICADO', () => {
    const a = item(1, { status: 'CONFERIDO', lancamentoId: 10 });
    const b = item(2);
    const r = casarItens([b], [cand(11)], ctx, [a]);
    expect(r.atualizacoes[0]?.status).toBe('DUPLICADO');
  });
});
