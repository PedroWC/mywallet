import { describe, expect, test } from 'bun:test';
import type { ConferenciaDto } from '@extrato/shared';
import { formularioDaFatura, pdfDeFatura } from '../../support/fatura';
import { montarLedger } from '../../support/ledger-http';

const corpo = async <T>(res: Response) => (await res.json()) as T;

async function montar() {
  const l = await montarLedger({ comCredito: false });
  l.relogio.definir('2026-12-20T15:00:00Z');
  const u = await l.novoUsuario('Sílvia Símbolos');
  const res = await u.pedir('POST', '/meios-pagamento', {
    nome: 'C6 crédito',
    tipo: 'CREDITO',
    diaFechamento: 31,
    diaVencimento: 7,
    emissor: 'C6',
  });
  expect(res.status).toBe(201);
  return { u, credito: (await corpo<{ id: number }>(res)).id };
}

describe('item de fatura sem descrição legível (M-02)', () => {
  test('CA-05: linha "05/12 *** 10,00" não derruba a importação e o item aparece na conferência', async () => {
    const { u, credito } = await montar();
    const res = await u.pedir(
      'POST',
      '/faturas/importar',
      formularioDaFatura(pdfDeFatura(['05/12 *** 10,00', '06/12 COMPER 40,00'], '50,00'), {
        meioPagamentoId: credito,
      }),
    );
    expect(res.status).toBe(201);
    const c = await corpo<ConferenciaDto>(res);
    expect(c.itens.map((i) => i.descricao).sort()).toEqual(['***', 'COMPER']);
    expect(c.fatura.diferencaExtracao).toBe(0);
  });

  test('CA-06: criar lançamento com estabelecimento "***" responde 400 com erro no campo, não 500', async () => {
    const { u, credito } = await montar();
    const res = await u.pedir('POST', '/lancamentos', {
      valor: 1000,
      estabelecimento: '***',
      data: '2026-12-05',
      meioPagamentoId: credito,
      responsavelId: u.titular,
    });
    expect(res.status).toBe(400);
    const p = await corpo<{ erros?: { campo: string }[] }>(res);
    expect(p.erros?.some((e) => e.campo === 'estabelecimento')).toBe(true);
  });

  test('CA-32: criar lançamento a partir do item "***" exige estabelecimento; informado, cria', async () => {
    const { u, credito } = await montar();
    const res = await u.pedir(
      'POST',
      '/faturas/importar',
      formularioDaFatura(pdfDeFatura(['05/12 *** 10,00'], '10,00'), { meioPagamentoId: credito }),
    );
    expect(res.status).toBe(201);
    const c = await corpo<ConferenciaDto>(res);
    const item = c.itens[0];
    expect(item?.descricao).toBe('***');
    const rota = `/faturas/${c.fatura.id}/itens/${item?.id}`;

    const sem = await u.pedir('PATCH', rota, { acao: 'CRIAR_LANCAMENTO', responsavelId: u.titular });
    expect(sem.status).toBeLessThan(500);
    expect(sem.status).toBeGreaterThanOrEqual(400);
    const depoisDaFalha = await u.pedir('GET', `/faturas/${c.fatura.id}`);
    const pendente = (await corpo<ConferenciaDto>(depoisDaFalha)).itens[0];
    expect(pendente?.status).toBe('SO_NA_FATURA');
    expect(pendente?.lancamento).toBeNull();

    const com = await u.pedir('PATCH', rota, {
      acao: 'CRIAR_LANCAMENTO',
      responsavelId: u.titular,
      estabelecimento: 'Banca da esquina',
    });
    expect(com.status).toBe(200);
  });
});
