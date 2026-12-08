import { describe, expect, test } from 'bun:test';
import type { LancamentoDto, PadroesLancamentoDto, SugestaoEstabelecimentoDto } from '@extrato/shared';
import { montarLedger } from '../../support/ledger-http';

const corpo = async <T>(res: Response) => (await res.json()) as T;

describe('HTTP de lançamentos: sugestões, padrões e fatura fechada', () => {
  test('HU-10 #1 / RF-LAN-05/06: sugestão traz categoria, meio e responsável do último uso', async () => {
    const { pedir, credito, mercado, novoUsuario } = await montarLedger();
    const mae = await corpo<{ id: number }>(await pedir('POST', '/responsaveis', { nome: 'Mãe' }));
    const res = await pedir('POST', '/lancamentos', {
      valor: 2000,
      estabelecimento: 'Comper',
      meioPagamentoId: credito,
      responsavelId: mae.id,
      categoriaId: mercado,
    });
    expect(res.status).toBe(201);

    const s = await pedir('GET', '/lancamentos/sugestoes?prefixo=comp');
    expect(s.status).toBe(200);
    const { itens } = await corpo<{ itens: SugestaoEstabelecimentoDto[] }>(s);
    expect(itens[0]).toEqual({
      estabelecimento: 'Comper',
      tipo: 'DESPESA',
      categoriaId: mercado,
      meioPagamentoId: credito,
      responsavelId: mae.id,
    });
    expect((await pedir('GET', '/lancamentos/sugestoes?prefixo=c')).status).toBe(400);

    const b = await novoUsuario('Bruno Sugestões');
    const deB = await corpo<{ itens: unknown[] }>(
      await b.pedir('GET', '/lancamentos/sugestoes?prefixo=comp'),
    );
    expect(deB.itens).toHaveLength(0);
  });

  test('padrões do formulário: último meio ativo usado, senão o primeiro ativo; hoje no fuso preferido', async () => {
    const { pedir, contaPropria, titular } = await montarLedger({ comCredito: false });
    const padroes = async () => corpo<PadroesLancamentoDto>(await pedir('GET', '/lancamentos/padroes'));
    expect(await padroes()).toEqual({
      meioPagamentoId: contaPropria,
      responsavelId: titular,
      hoje: '2026-12-07',
    });

    const credito = await corpo<{ id: number }>(
      await pedir('POST', '/meios-pagamento', {
        nome: 'C6 crédito',
        tipo: 'CREDITO',
        diaFechamento: 10,
        diaVencimento: 17,
        emissor: 'C6',
      }),
    );
    await pedir('POST', '/lancamentos', {
      valor: 100,
      estabelecimento: 'Comper',
      meioPagamentoId: credito.id,
      responsavelId: titular,
    });
    expect((await padroes()).meioPagamentoId).toBe(credito.id);

    await pedir('POST', `/meios-pagamento/${credito.id}/inativar`);
    expect((await padroes()).meioPagamentoId).toBe(contaPropria);

    const prefs = await corpo<Record<string, unknown>>(await pedir('GET', '/preferencias'));
    expect((await pedir('PUT', '/preferencias', { ...prefs, fuso: 'Pacific/Kiritimati' })).status).toBe(200);
    expect((await padroes()).hoje).toBe('2026-12-08');
  });

  test('HU-11 #3 / RN-LAN-09: fatura fechada bloqueia mudar data e excluir, mas aceita categoria', async () => {
    const { pedir, contaPropria, titular, mercado } = await montarLedger({
      faturaFechada: () => ({ emFaturaFechada: async () => true }),
    });
    const l = await corpo<LancamentoDto>(
      await pedir('POST', '/lancamentos', {
        valor: 1000,
        estabelecimento: 'Comper',
        data: '2026-12-05',
        meioPagamentoId: contaPropria,
        responsavelId: titular,
      }),
    );
    expect(l.emFaturaFechada).toBe(true);
    const base = {
      valor: 1000,
      estabelecimento: 'Comper',
      data: '2026-12-05',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
    };
    const data = await pedir('PUT', `/lancamentos/${l.id}`, { ...base, data: '2026-12-06' });
    expect(data.status).toBe(422);
    const p = await corpo<{ code: string; detail: string }>(data);
    expect(p.code).toBe('FATURA_FECHADA');
    expect(p.detail).toBe('Fatura fechada. Reabra para editar este lançamento.');

    const categoria = await pedir('PUT', `/lancamentos/${l.id}`, { ...base, categoriaId: mercado });
    expect(categoria.status).toBe(200);
    expect((await corpo<LancamentoDto>(categoria)).emFaturaFechada).toBe(true);

    const del = await pedir('DELETE', `/lancamentos/${l.id}?confirmarConferido=true`);
    expect(del.status).toBe(422);
    expect((await corpo<{ code: string }>(del)).code).toBe('FATURA_FECHADA');
  });

  test('sem token responde 401; corpo inválido responde 400 ENTRADA_INVALIDA', async () => {
    const { app, pedir } = await montarLedger({ comCredito: false });
    expect((await app.request('/api/v1/lancamentos')).status).toBe(401);
    const ruim = await pedir('POST', '/lancamentos', { valor: 'dez' });
    expect(ruim.status).toBe(400);
    expect((await corpo<{ code: string }>(ruim)).code).toBe('ENTRADA_INVALIDA');
  });
});
