import { describe, expect, test } from 'bun:test';
import type { EstatisticasVeiculoDto } from '@extrato/shared';
import { montarLedger } from '../../support/ledger-http';

// Funcionalidade 8, F3: estatísticas do veículo (RN-VEI-05..07; CA-12..CA-19).
const json = async <T>(res: Response) => (await res.json()) as T;

async function montar() {
  const l = await montarLedger();
  const veiculo = async (nome = 'Civic') =>
    (await json<{ id: number }>(await l.pedir('POST', '/veiculos', { nome, combustivelPadrao: 'GASOLINA' })))
      .id;
  const gasolina = (
    await json<{ id: number }>(await l.pedir('POST', '/categorias', { nome: 'Gasolina', combustivel: true }))
  ).id;
  const abastecer = (
    veiculoId: number,
    data: string,
    odometroKm: number,
    valor: number,
    extra: object = {},
  ) =>
    l.pedir('POST', '/lancamentos', {
      valor,
      estabelecimento: `Posto ${data}`,
      data,
      meioPagamentoId: l.contaPropria,
      responsavelId: l.titular,
      categoriaId: gasolina,
      abastecimento: { veiculoId, odometroKm, precoLitro: 5000, ...extra },
    });
  const estatisticas = (id: number, query = '') => l.pedir('GET', `/veiculos/${id}/estatisticas${query}`);
  return { ...l, veiculo, abastecer, estatisticas };
}

describe('estatísticas do veículo (F3)', () => {
  test('CA-12/CA-13: consumo, km, gasto e custo por km entre tanques cheios', async () => {
    const m = await montar();
    const v = await m.veiculo();
    expect((await m.abastecer(v, '2026-10-01', 10000, 20000)).status).toBe(201);
    expect((await m.abastecer(v, '2026-11-01', 10400, 20000)).status).toBe(201);
    const res = await m.estatisticas(v, '?de=2026-01-01&ate=2026-12-31');
    expect(res.status).toBe(200);
    const e = await json<EstatisticasVeiculoDto>(res);
    expect(e.veiculo).toEqual({ id: v, nome: 'Civic' });
    expect(e.totais.abastecimentos).toBe(2);
    expect(e.totais.gasto).toBe(40000);
    expect(e.totais.kmRodados).toBe(400);
    expect(e.totais.consumo?.kmPorLitroCentesimos).toBe(1000); // 400 km / 40 l
    expect(e.abastecimentos).toHaveLength(2);
  });

  test('CA-18: veículo sem abastecimentos devolve totais zerados e consumo nulo', async () => {
    const m = await montar();
    const v = await m.veiculo();
    const e = await json<EstatisticasVeiculoDto>(await m.estatisticas(v));
    expect(e.totais.abastecimentos).toBe(0);
    expect(e.totais.consumo).toBeNull();
    expect(e.periodo.ate).toBe('2026-12-07');
    expect(e.periodo.de).toBe('2026-01-01');
  });

  test('período invertido é recusado com 400', async () => {
    const m = await montar();
    const v = await m.veiculo();
    expect((await m.estatisticas(v, '?de=2026-12-01&ate=2026-01-01')).status).toBe(400);
  });

  test('RN-ISO: veículo de outro usuário responde 404, igual ao inexistente', async () => {
    const m = await montar();
    const b = await m.novoUsuario('Bruno Estat');
    const alheio = (await json<{ id: number }>(await b.pedir('POST', '/veiculos', { nome: 'Alheio' }))).id;
    const res = await m.estatisticas(alheio);
    expect(res.status).toBe(404);
    const inexistente = await m.estatisticas(999999);
    expect(inexistente.status).toBe(404);
  });
});
