import { describe, expect, test } from 'bun:test';
import { mesclarExtrato, saldoAReceber, situacaoDoSaldo } from './saldo';

describe('saldo a receber (RN-ARE-02, RN-ARE-03)', () => {
  test('RN-ARE-02: despesas - estornos - recebidos + pagos', () => {
    expect(saldoAReceber({ despesas: 35000, estornos: 0, recebidos: 26710, pagos: 0 })).toBe(8290);
    expect(saldoAReceber({ despesas: 35000, estornos: 1000, recebidos: 0, pagos: 500 })).toBe(34500);
  });

  test('RN-ARE-03: sinal do saldo define a situação', () => {
    expect(situacaoDoSaldo(8290)).toBe('DEVE_A_VOCE');
    expect(situacaoDoSaldo(-500)).toBe('VOCE_DEVE');
    expect(situacaoDoSaldo(0)).toBe('QUITADO');
  });
});

describe('mesclarExtrato (UC-13 passo 2)', () => {
  const lanc = (id: number, data: string) => ({
    origem: 'LANCAMENTO' as const,
    id,
    data,
    descricao: `L${id}`,
    tipo: 'DESPESA' as const,
    valor: 100,
    parcela: null,
  });
  const acerto = (id: number, data: string) => ({
    origem: 'ACERTO' as const,
    id,
    data,
    descricao: null,
    sentido: 'RECEBIDO' as const,
    valor: 50,
  });

  test('ordena por data decrescente e depois id decrescente', () => {
    const r = mesclarExtrato(
      [lanc(1, '2026-12-01'), lanc(2, '2026-12-05')],
      [acerto(7, '2026-12-05'), acerto(3, '2026-12-09')],
      10,
    );
    expect(r.truncado).toBe(false);
    expect(r.movimentos.map((m) => `${m.origem}${m.id}`)).toEqual([
      'ACERTO3',
      'ACERTO7',
      'LANCAMENTO2',
      'LANCAMENTO1',
    ]);
  });

  test('empate de data: acerto antes do lançamento (na lista decrescente), id decrescente dentro da origem', () => {
    // Ids altos no lançamento para provar que a origem decide antes do id.
    const r = mesclarExtrato(
      [lanc(90, '2026-12-05'), lanc(91, '2026-12-05')],
      [acerto(2, '2026-12-05'), acerto(1, '2026-12-05')],
      10,
    );
    expect(r.movimentos.map((m) => `${m.origem}${m.id}`)).toEqual([
      'ACERTO2',
      'ACERTO1',
      'LANCAMENTO91',
      'LANCAMENTO90',
    ]);
  });

  test('marca truncado quando passa do limite e corta nele', () => {
    const r = mesclarExtrato([lanc(1, '2026-12-01'), lanc(2, '2026-12-02')], [acerto(3, '2026-12-03')], 2);
    expect(r.truncado).toBe(true);
    expect(r.movimentos).toHaveLength(2);
    expect(mesclarExtrato([lanc(1, '2026-12-01')], [], 1).truncado).toBe(false);
  });
});
