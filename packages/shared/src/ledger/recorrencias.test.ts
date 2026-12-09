import { describe, expect, test } from 'bun:test';
import { recorrenciaEntradaSchema } from './recorrencias';

const base = {
  descricao: ' Internet ',
  valorPadrao: 9990,
  diaMes: 10,
  meioPagamentoId: 1,
  responsavelId: 2,
  inicioCompetencia: '2026-12',
};

describe('recorrenciaEntradaSchema (RF-FIX)', () => {
  test('aplica padrões e copia a descrição para o estabelecimento', () => {
    const r = recorrenciaEntradaSchema.parse(base);
    expect(r.descricao).toBe('Internet');
    expect(r.estabelecimento).toBe('Internet');
    expect(r.tipo).toBe('DESPESA');
    expect(r.valorVariavel).toBe(false);
    expect(r.categoriaId).toBeNull();
  });
  test('tipo ESTORNO falha', () => {
    expect(recorrenciaEntradaSchema.safeParse({ ...base, tipo: 'ESTORNO' }).success).toBe(false);
  });
  test.each([32, 'x'])('diaMes %p → mensagem de dia', (diaMes) => {
    const r = recorrenciaEntradaSchema.safeParse({ ...base, diaMes });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe('Use um dia entre 1 e 31.');
  });
  test('descrição vazia', () => {
    const r = recorrenciaEntradaSchema.safeParse({ ...base, descricao: '  ' });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe('Informe a descrição.');
  });
});

test('fixo: estabelecimento "-", ou descrição "-" sem estabelecimento, é recusado no campo estabelecimento', () => {
  const fixo = {
    descricao: 'Internet',
    valorPadrao: 100,
    diaMes: 5,
    meioPagamentoId: 1,
    responsavelId: 1,
    inicioCompetencia: '2026-12',
  };
  for (const entrada of [
    { ...fixo, estabelecimento: '-' },
    { ...fixo, descricao: '?' },
  ]) {
    const r = recorrenciaEntradaSchema.safeParse(entrada);
    expect(r.error?.issues.map((i) => [i.path.join('.'), i.message])).toEqual([
      ['estabelecimento', 'Informe o estabelecimento.'],
    ]);
  }
});

describe('LIMITE_MESES_GERACAO (revisão final)', () => {
  test('constante única compartilhada por API e web vale 12', async () => {
    const { LIMITE_MESES_GERACAO } = await import('../index');
    expect(LIMITE_MESES_GERACAO).toBe(12);
  });
});
