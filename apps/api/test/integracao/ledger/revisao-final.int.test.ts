import { describe, expect, test } from 'bun:test';
import type { LancamentoDto, PadroesLancamentoDto, SugestaoEstabelecimentoDto } from '@extrato/shared';
import { LancamentoRepositorioOracle } from '../../../src/modules/ledger/infra/lancamento-repositorio-oracle';
import { Competencia } from '../../../src/shared-kernel';
import { cadastrosBasicos } from '../../support/lancamentos';
import { montarLedger } from '../../support/ledger-http';
import { consultar, obterOracleDeTeste } from '../../support/oracle';
import { criarUsuarioDeTeste } from '../../support/usuarios';

const corpo = async <T>(res: Response) => (await res.json()) as T;

describe('revisão final da Fase 2', () => {
  test('limites em caracteres: texto acentuado no limite do zod grava e volta igual (004)', async () => {
    const { pedir, contaPropria, titular, pool } = await montarLedger({ comCredito: false });
    const nome80 = `${'Ação São João ç'.repeat(5)}ÇÃOçãoçãoçãoçã`.slice(0, 80);
    expect(nome80.length).toBe(80);
    const cat = await pedir('POST', '/categorias', { nome: nome80 });
    expect(cat.status).toBe(201);
    expect((await corpo<{ nome: string }>(cat)).nome).toBe(nome80);
    const resp = await pedir('POST', '/responsaveis', { nome: nome80.replaceAll('A', 'Á') });
    expect(resp.status).toBe(201);
    const meio = await pedir('POST', '/meios-pagamento', { nome: nome80.replaceAll('A', 'Â'), tipo: 'PIX' });
    expect(meio.status).toBe(201);

    const observacao = 'ãçéõú'.repeat(100);
    const estabelecimento = 'Pão de Açúcar '.repeat(15).slice(0, 200);
    const res = await pedir('POST', '/lancamentos', {
      valor: 1234,
      estabelecimento,
      observacao,
      meioPagamentoId: contaPropria,
      responsavelId: titular,
    });
    expect(res.status).toBe(201);
    const l = await corpo<LancamentoDto>(res);
    const lido = await corpo<LancamentoDto>(await pedir('GET', `/lancamentos/${l.id}`));
    expect(lido.observacao).toBe(observacao);
    expect(lido.estabelecimento).toBe(estabelecimento.trim());

    const nome120 = 'Conceição Ângela '.repeat(8).slice(0, 120);
    const u = await criarUsuarioDeTeste(pool, { nome: nome120 });
    const [linha] = await consultar<{ NOME: string }>(pool, 'SELECT nome FROM usuario WHERE id = :id', {
      id: u.id,
    });
    expect(linha?.NOME).toBe(nome120);
  });

  test('RN-LAN-04: PUT só com categoria sobre lançamento manual mantém competência e flag', async () => {
    const { pedir, contaPropria, titular, mercado } = await montarLedger({ comCredito: false });
    const base = {
      valor: 1000,
      estabelecimento: 'Padaria',
      data: '2026-12-05',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
    };
    const l = await corpo<LancamentoDto>(
      await pedir('POST', '/lancamentos', { ...base, competencia: '2027-03' }),
    );
    expect([l.competencia, l.competenciaManual]).toEqual(['2027-03', true]);
    const res = await pedir('PUT', `/lancamentos/${l.id}`, { ...base, categoriaId: mercado });
    expect(res.status).toBe(200);
    const salvo = await corpo<LancamentoDto>(res);
    expect([salvo.competencia, salvo.competenciaManual, salvo.categoria?.id]).toEqual([
      '2027-03',
      true,
      mercado,
    ]);

    const volta = await corpo<LancamentoDto>(
      await pedir('PUT', `/lancamentos/${l.id}`, { ...base, competencia: null }),
    );
    expect([volta.competencia, volta.competenciaManual]).toEqual(['2026-12', false]);
  });

  test('RN-LAN-05: PUT só com observação em automático mantém a competência gravada mesmo após mudar o fechamento', async () => {
    const { pedir, credito, titular } = await montarLedger();
    const base = {
      valor: 2500,
      estabelecimento: 'Livraria',
      data: '2026-12-12',
      meioPagamentoId: credito,
      responsavelId: titular,
    };
    const l = await corpo<LancamentoDto>(await pedir('POST', '/lancamentos', base));
    expect([l.competencia, l.competenciaManual]).toEqual(['2027-01', false]);
    const meio = await pedir('PUT', `/meios-pagamento/${credito}`, {
      nome: 'C6 crédito',
      tipo: 'CREDITO',
      diaFechamento: 15,
      diaVencimento: 22,
      emissor: 'C6',
    });
    expect(meio.status).toBe(200);
    const salvo = await corpo<LancamentoDto>(
      await pedir('PUT', `/lancamentos/${l.id}`, { ...base, observacao: 'presente' }),
    );
    expect([salvo.competencia, salvo.competenciaManual, salvo.observacao]).toEqual([
      '2027-01',
      false,
      'presente',
    ]);

    // Mudou a data: recalcula com o fechamento novo (15).
    const recalculado = await corpo<LancamentoDto>(
      await pedir('PUT', `/lancamentos/${l.id}`, { ...base, data: '2026-12-13' }),
    );
    expect([recalculado.competencia, recalculado.competenciaManual]).toEqual(['2026-12', false]);
  });

  test('RF-LAN-05/06: padrões e sugestões seguem o último lançado (criado_em), não a data do lançamento', async () => {
    const { pedir, credito, contaPropria, titular } = await montarLedger();
    const futuro = await pedir('POST', '/lancamentos', {
      valor: 100,
      estabelecimento: 'Comper',
      data: '2026-12-20',
      meioPagamentoId: credito,
      responsavelId: titular,
    });
    expect(futuro.status).toBe(201);
    const retroativo = await pedir('POST', '/lancamentos', {
      valor: 200,
      estabelecimento: 'Comper',
      data: '2026-12-01',
      meioPagamentoId: contaPropria,
      responsavelId: titular,
    });
    expect(retroativo.status).toBe(201);
    const padroes = await corpo<PadroesLancamentoDto>(await pedir('GET', '/lancamentos/padroes'));
    expect(padroes.meioPagamentoId).toBe(contaPropria);
    const { itens } = await corpo<{ itens: SugestaoEstabelecimentoDto[] }>(
      await pedir('GET', '/lancamentos/sugestoes?prefixo=comp'),
    );
    expect(itens[0]?.meioPagamentoId).toBe(contaPropria);
  });

  test('RNF-19: valor grava e lê igual com NLS_NUMERIC_CHARACTERS invertido', async () => {
    const { pool } = await obterOracleDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    const c = await cadastrosBasicos(pool, u.id);
    const cx = await pool.getConnection();
    try {
      await cx.execute(`ALTER SESSION SET NLS_NUMERIC_CHARACTERS = ',.'`);
      const repo = new LancamentoRepositorioOracle(cx, u.id);
      const dados = {
        tipo: 'DESPESA' as const,
        data: '2026-12-10',
        competencia: Competencia.de(2026, 12),
        competenciaManual: false,
        estabelecimento: 'Comper',
        estabelecimentoNormalizado: 'comper',
        observacao: null,
        valor: 4590,
        meioPagamentoId: c.contaPropriaId,
        responsavelId: c.titularId,
        categoriaId: null,
        pagoComReserva: false,
        aConfirmar: false,
        conferido: false,
        conferidoEm: null,
        parcelamentoId: null,
        recorrenciaId: null,
        parcelaNumero: null,
        importacaoId: null,
        chaveImportacao: null,
      };
      const id = await repo.inserir(dados);
      expect((await repo.buscar(id))?.valor).toBe(4590);
      await repo.atualizar(id, { ...dados, valor: 123456 });
      expect((await repo.buscar(id))?.valor).toBe(123456);
      const dup = await repo.buscarDuplicados({
        data: '2026-12-10',
        valor: 123456,
        estabelecimentoNormalizado: 'comper',
      });
      expect(dup.map((d) => d.id)).toEqual([id]);
      const [bruto] =
        (
          await cx.execute<{ V: string }>(
            `SELECT TO_CHAR(valor, 'FM999990D00') AS v FROM lancamento WHERE id = :id`,
            { id },
          )
        ).rows ?? [];
      expect(bruto?.V).toBe('1234,56');
    } finally {
      await cx.rollback();
      await cx.execute(`ALTER SESSION SET NLS_NUMERIC_CHARACTERS = '.,'`).catch(() => {});
      await cx.close();
    }
  });
});
