import { describe, expect, test } from 'bun:test';
import type { LancamentoDto } from '@extrato/shared';
import { montarLedger } from '../../support/ledger-http';

const corpo = async <T>(res: Response) => (await res.json()) as T;

describe('Idempotency-Key e alerta de duplicidade (HU-09 #6, HU-10, RNF-21, RN-LAN-07)', () => {
  test('HU-09 #6 / RNF-21: mesma chave e mesmo corpo devolvem o mesmo lançamento sem duplicar', async () => {
    const { pedir, contaPropria, titular, contar, u } = await montarLedger();
    const chave = `k-${crypto.randomUUID()}`;
    const dados = {
      valor: 4590,
      estabelecimento: 'Comper',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
    };
    const r1 = await pedir('POST', '/lancamentos', dados, { 'Idempotency-Key': chave });
    const r2 = await pedir('POST', '/lancamentos', dados, { 'Idempotency-Key': chave });
    expect(r1.status).toBe(201);
    expect(r2.status).toBe(201);
    expect(r1.headers.get('Idempotency-Replayed')).toBeNull();
    expect(r2.headers.get('Idempotency-Replayed')).toBe('true');
    const l1 = await corpo<LancamentoDto>(r1);
    expect(await corpo<LancamentoDto>(r2)).toEqual(l1);
    expect(await contar('SELECT COUNT(*) AS n FROM lancamento WHERE usuario_id = :u', { u: u.id })).toBe(1);

    const outro = await pedir(
      'POST',
      '/lancamentos',
      { ...dados, valor: 4591 },
      { 'Idempotency-Key': chave },
    );
    expect(outro.status).toBe(409);
    expect((await corpo<{ code: string }>(outro)).code).toBe('IDEMPOTENCIA_CONFLITO');

    const ruim = await pedir('POST', '/lancamentos', dados, { 'Idempotency-Key': 'x' });
    expect(ruim.status).toBe(400);
    expect((await corpo<{ code: string }>(ruim)).code).toBe('IDEMPOTENCIA_CHAVE_INVALIDA');
  });

  test('Review Focus 3: dois POST concorrentes com a mesma chave gravam um só', async () => {
    const { pedir, contaPropria, titular, contar, u } = await montarLedger();
    const chave = `k-${crypto.randomUUID()}`;
    const dados = {
      valor: 1234,
      estabelecimento: 'Paralelo',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
    };
    const [a, b] = await Promise.all([
      pedir('POST', '/lancamentos', dados, { 'Idempotency-Key': chave }),
      pedir('POST', '/lancamentos', dados, { 'Idempotency-Key': chave }),
    ]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect((await corpo<LancamentoDto>(a)).id).toBe((await corpo<LancamentoDto>(b)).id);
    expect(await contar('SELECT COUNT(*) AS n FROM lancamento WHERE usuario_id = :u', { u: u.id })).toBe(1);
  });

  test('HU-10 #2/#3 / RN-LAN-07: duplicado alerta com 409, confirmação grava e o alerta lista todos', async () => {
    const { pedir, contaPropria, titular } = await montarLedger();
    const dados = {
      valor: 4590,
      estabelecimento: 'Comper',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
    };
    const primeiro = await corpo<LancamentoDto>(await pedir('POST', '/lancamentos', dados));

    const chave = `k-${crypto.randomUUID()}`;
    const segundo = { ...dados, estabelecimento: 'COMPER ' };
    const alerta = await pedir('POST', '/lancamentos', segundo, { 'Idempotency-Key': chave });
    expect(alerta.status).toBe(409);
    expect(alerta.headers.get('content-type')).toContain('application/problem+json');
    const p = await corpo<{ code: string; detail: string; duplicados: LancamentoDto[] }>(alerta);
    expect(p.code).toBe('POSSIVEL_DUPLICIDADE');
    expect(p.detail).toBe('Já existe um lançamento igual em 07/12/2026. Salvar mesmo assim?');
    expect(p.duplicados[0]?.id).toBe(primeiro.id);
    expect(p.duplicados[0]?.meioPagamento?.id).toBe(contaPropria);

    const confirmado = await pedir(
      'POST',
      '/lancamentos',
      { ...segundo, confirmarDuplicidade: true },
      { 'Idempotency-Key': chave },
    );
    expect(confirmado.status).toBe(201);
    const idSegundo = (await corpo<LancamentoDto>(confirmado)).id;

    const terceiro = await pedir('POST', '/lancamentos', dados);
    expect(terceiro.status).toBe(409);
    const ids = (await corpo<{ duplicados: LancamentoDto[] }>(terceiro)).duplicados.map((d) => d.id);
    expect(ids.sort((x, y) => x - y)).toEqual([primeiro.id, idSegundo].sort((x, y) => x - y));
  });

  test('HU-10 / RN-LAN-07: edição que vira duplicata alerta; sem mudar a chave não alerta', async () => {
    const { pedir, contaPropria, titular } = await montarLedger();
    const dados = {
      valor: 800,
      estabelecimento: 'Comper',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
    };
    await pedir('POST', '/lancamentos', dados);
    const b = await corpo<LancamentoDto>(await pedir('POST', '/lancamentos', { ...dados, valor: 900 }));
    const put = { ...dados, data: '2026-12-07' };
    const alerta = await pedir('PUT', `/lancamentos/${b.id}`, put);
    expect(alerta.status).toBe(409);
    expect((await corpo<{ code: string }>(alerta)).code).toBe('POSSIVEL_DUPLICIDADE');
    expect((await pedir('PUT', `/lancamentos/${b.id}`, { ...put, confirmarDuplicidade: true })).status).toBe(
      200,
    );
    const soObs = await pedir('PUT', `/lancamentos/${b.id}`, { ...put, observacao: 'ok' });
    expect(soObs.status).toBe(200);
  });
});

describe('Idempotency-Key: repetição antes das validações (RNF-21)', () => {
  test('RNF-21: meio inativado depois do original não impede a repetição', async () => {
    const { pedir, credito, titular } = await montarLedger();
    const chave = `k-${crypto.randomUUID()}`;
    const dados = {
      valor: 999,
      estabelecimento: 'Sorveteria',
      meioPagamentoId: credito,
      responsavelId: titular,
    };
    const r1 = await pedir('POST', '/lancamentos', dados, { 'Idempotency-Key': chave });
    expect(r1.status).toBe(201);
    expect((await pedir('POST', `/meios-pagamento/${credito}/inativar`)).status).toBe(200);
    const r2 = await pedir('POST', '/lancamentos', dados, { 'Idempotency-Key': chave });
    expect(r2.status).toBe(201);
    expect(r2.headers.get('Idempotency-Replayed')).toBe('true');
    expect((await corpo<LancamentoDto>(r2)).id).toBe((await corpo<LancamentoDto>(r1)).id);
  });

  test('RNF-21: repetição de lançamento já excluído responde 404', async () => {
    const { pedir, contaPropria, titular } = await montarLedger();
    const chave = `k-${crypto.randomUUID()}`;
    const dados = {
      valor: 321,
      estabelecimento: 'Banca',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
    };
    const l = await corpo<LancamentoDto>(
      await pedir('POST', '/lancamentos', dados, { 'Idempotency-Key': chave }),
    );
    expect((await pedir('DELETE', `/lancamentos/${l.id}`)).status).toBe(204);
    const r = await pedir('POST', '/lancamentos', dados, { 'Idempotency-Key': chave });
    expect(r.status).toBe(404);
  });

  test('RNF-21 / RN-LAN-07: sucesso com confirmarDuplicidade e reenvio sem ele é repetição', async () => {
    const { pedir, contaPropria, titular, contar, u } = await montarLedger();
    const dados = {
      valor: 4590,
      estabelecimento: 'Comper',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
    };
    await pedir('POST', '/lancamentos', dados);
    const chave = `k-${crypto.randomUUID()}`;
    const r1 = await pedir(
      'POST',
      '/lancamentos',
      { ...dados, confirmarDuplicidade: true },
      { 'Idempotency-Key': chave },
    );
    expect(r1.status).toBe(201);
    const r2 = await pedir('POST', '/lancamentos', dados, { 'Idempotency-Key': chave });
    expect(r2.status).toBe(201);
    expect(r2.headers.get('Idempotency-Replayed')).toBe('true');
    expect((await corpo<LancamentoDto>(r2)).id).toBe((await corpo<LancamentoDto>(r1)).id);
    expect(await contar('SELECT COUNT(*) AS n FROM lancamento WHERE usuario_id = :u', { u: u.id })).toBe(2);
  });
});
