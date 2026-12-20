import { describe, expect, test } from 'bun:test';
import type { MeuPlanoDto } from '@extrato/shared';
import { montarLedger } from '../../support/ledger-http';
import { atribuirPlano } from '../../support/planos';

const corpo = async <T>(res: Response) => (await res.json()) as T;
type Problema = { code: string; recurso?: string; limite?: number; uso?: number };

const lanc = (l: { contaPropria: number; titular: number }, extra: Record<string, unknown> = {}) => ({
  valor: 1000,
  estabelecimento: `Compra ${crypto.randomUUID().slice(0, 6)}`,
  data: '2026-12-05',
  meioPagamentoId: l.contaPropria,
  responsavelId: l.titular,
  ...extra,
});

describe('T2-O4 planos e cotas (ADR-18, RN-PLA)', () => {
  test('T2-O4 CA-P02: o lançamento além do limite do mês → 422 COTA_EXCEDIDA com recurso, limite e uso; nada gravado', async () => {
    const l = await montarLedger();
    await atribuirPlano(l.pool, l.u.id, { lancamentosPorMes: 2 });
    expect((await l.pedir('POST', '/lancamentos', lanc(l))).status).toBe(201);
    expect((await l.pedir('POST', '/lancamentos', lanc(l))).status).toBe(201);
    const res = await l.pedir('POST', '/lancamentos', lanc(l));
    expect(res.status).toBe(422);
    const p = await corpo<Problema>(res);
    expect(p.code).toBe('COTA_EXCEDIDA');
    expect(p).toMatchObject({ recurso: 'lancamentosPorMes', limite: 2, uso: 2 });
    expect(
      await l.contar('SELECT count(*)::int AS "N" FROM lancamento WHERE usuario_id = :u', { u: l.u.id }),
    ).toBe(2);
  });

  test('T2-O4 CA-P03: parcelamento conta as N parcelas e é recusado inteiro quando estoura', async () => {
    const l = await montarLedger();
    await atribuirPlano(l.pool, l.u.id, { lancamentosPorMes: 3 });
    const res = await l.pedir('POST', '/parcelamentos', {
      estabelecimento: 'Geladeira',
      valorParcela: 11247,
      totalParcelas: 4,
      dataCompra: '2026-12-05',
      meioPagamentoId: l.credito,
      responsavelId: l.titular,
    });
    expect(res.status).toBe(422);
    expect((await corpo<Problema>(res)).code).toBe('COTA_EXCEDIDA');
    expect(
      await l.contar('SELECT count(*)::int AS "N" FROM lancamento WHERE usuario_id = :u', { u: l.u.id }),
    ).toBe(0);
  });

  test('T2-O4 CA-P06: conta SOMENTE_LEITURA recusa escrita financeira (CONTA_SOMENTE_LEITURA) e segue lendo', async () => {
    const l = await montarLedger();
    await atribuirPlano(l.pool, l.u.id, {}, { status: 'SOMENTE_LEITURA' });
    const res = await l.pedir('POST', '/lancamentos', lanc(l));
    expect(res.status).toBe(422);
    expect((await corpo<Problema>(res)).code).toBe('CONTA_SOMENTE_LEITURA');
    expect((await l.pedir('GET', '/lancamentos')).status).toBe(200);
  });

  test('T2-O4 CA-P16: janela de histórico: 6 meses atrás passa, 7 meses atrás → 422 COTA_EXCEDIDA e nada gravado', async () => {
    const l = await montarLedger();
    await atribuirPlano(l.pool, l.u.id, { mesesDeHistorico: 6 });
    // relógio do ledger: 2026-12-07 → competência mais antiga aceita: 2026-06
    expect((await l.pedir('POST', '/lancamentos', lanc(l, { data: '2026-06-15' }))).status).toBe(201);
    const res = await l.pedir('POST', '/lancamentos', lanc(l, { data: '2026-05-15' }));
    expect(res.status).toBe(422);
    expect(await corpo<Problema>(res)).toMatchObject({
      code: 'COTA_EXCEDIDA',
      recurso: 'mesesDeHistorico',
      limite: 6,
    });
    const parcelado = await l.pedir('POST', '/parcelamentos', {
      estabelecimento: 'Antigo',
      valorParcela: 1000,
      totalParcelas: 2,
      dataCompra: '2026-04-10',
      meioPagamentoId: l.credito,
      responsavelId: l.titular,
    });
    expect(parcelado.status).toBe(422);
    expect(
      await l.contar('SELECT count(*)::int AS "N" FROM lancamento WHERE usuario_id = :u', { u: l.u.id }),
    ).toBe(1);
  });

  test('T2-O4 CA-P05: fixos gerados automaticamente contam, mas nunca são recusados pela cota', async () => {
    const l = await montarLedger();
    await atribuirPlano(l.pool, l.u.id, { lancamentosPorMes: 5 });
    const fixo = await l.pedir('POST', '/recorrencias', {
      descricao: 'Internet',
      valorPadrao: 9990,
      diaMes: 10,
      meioPagamentoId: l.contaPropria,
      responsavelId: l.titular,
      inicioCompetencia: '2026-12',
    });
    expect(fixo.status).toBe(201);
    // o uso do mês já passa do limite (cota extra negativa não existe: lota com lançamentos)
    for (let i = 0; i < 5; i++) {
      expect((await l.pedir('POST', '/lancamentos', lanc(l))).status).toBe(201);
    }
    expect((await l.pedir('POST', '/lancamentos', lanc(l))).status).toBe(422);
    const gerado = await l.pedir('POST', '/recorrencias/geracao', { competencia: '2026-12' });
    expect(gerado.status).toBe(200);
    expect((await corpo<{ criados: number }>(gerado)).criados).toBe(1);
  });

  test('T2-O4 CA-P05: limites de cadastro (meios de pagamento e responsáveis) e de tokens de API → 422 COTA_EXCEDIDA', async () => {
    const l = await montarLedger();
    await atribuirPlano(l.pool, l.u.id, { meiosPagamento: 2, responsaveis: 1, tokensApi: 0 });
    const meio = await l.pedir('POST', '/meios-pagamento', { nome: 'Outro', tipo: 'PIX' });
    expect(meio.status).toBe(422);
    expect((await corpo<Problema>(meio)).code).toBe('COTA_EXCEDIDA');
    const resp = await l.pedir('POST', '/responsaveis', { nome: 'Mãe' });
    expect(resp.status).toBe(422);
    expect((await corpo<Problema>(resp)).code).toBe('COTA_EXCEDIDA');
    const token = await l.pedir('POST', '/tokens-api', {
      nome: 'agente',
      validadeDias: 30,
      escopos: ['lancamentos:criar'],
    });
    expect(token.status).toBe(422);
    expect((await corpo<Problema>(token)).code).toBe('COTA_EXCEDIDA');
  });

  test('T2-O4 CA-P07: limites_extra soma sobre o plano', async () => {
    const l = await montarLedger();
    await atribuirPlano(l.pool, l.u.id, { lancamentosPorMes: 1 }, { limitesExtra: { lancamentosPorMes: 2 } });
    expect((await l.pedir('POST', '/lancamentos', lanc(l))).status).toBe(201);
    expect((await l.pedir('POST', '/lancamentos', lanc(l))).status).toBe(201);
    expect((await l.pedir('POST', '/lancamentos', lanc(l))).status).toBe(422);
  });

  test('T2-O4 CA-P15: a cota de um usuário não afeta o outro', async () => {
    const l = await montarLedger();
    await atribuirPlano(l.pool, l.u.id, { lancamentosPorMes: 0 });
    const b = await l.novoUsuario('Bia Livre');
    expect((await l.pedir('POST', '/lancamentos', lanc(l))).status).toBe(422);
    expect((await b.pedir('POST', '/lancamentos', lanc(b))).status).toBe(201);
  });

  test('T2-O4 CA-P10: GET /eu/plano mostra plano, status, limites e uso do próprio usuário; sem token → 401', async () => {
    const l = await montarLedger();
    await atribuirPlano(l.pool, l.u.id, { lancamentosPorMes: 5, etiquetas: 3 });
    await l.pedir('POST', '/lancamentos', lanc(l));
    const res = await l.pedir('GET', '/eu/plano');
    expect(res.status).toBe(200);
    const d = await corpo<MeuPlanoDto>(res);
    expect(d.status).toBe('ATIVA');
    expect(d.limites).toMatchObject({ lancamentosPorMes: 5, etiquetas: 3 });
    expect(d.uso.lancamentosPorMes).toBe(1);
    const sem = await l.app.request('/api/v1/eu/plano', { headers: { 'X-Real-IP': '198.51.100.88' } });
    expect(sem.status).toBe(401);
  });
});
