import { describe, expect, test } from 'bun:test';
import type { ConferenciaDto, LancamentoDto } from '@extrato/shared';
import type { Conexao } from '../../../src/infra/oracle/conexao';
import { UnitOfWorkOracle } from '../../../src/infra/oracle/unit-of-work';
import { criarModuloLedger } from '../../../src/modules/ledger/composicao';
import { criarConsultaCadastros } from '../../../src/modules/registry/application/consulta-cadastros';
import { criarRepositoriosRegistry } from '../../../src/modules/registry/infra/repositorios-oracle';
import type { DepsStatement } from '../../../src/modules/statement/application/deps';
import { ExcluirFatura } from '../../../src/modules/statement/application/excluir-fatura';
import { ImportarFatura } from '../../../src/modules/statement/application/importar-fatura';
import { criarDepsStatement } from '../../../src/modules/statement/composicao';
import { Competencia } from '../../../src/shared-kernel';
import { formularioDaFatura, pdfDeFatura } from '../../support/fatura';
import { montarLedger } from '../../support/ledger-http';
import { consultar } from '../../support/oracle';

const AGORA = '2026-12-20T15:00:00Z';
type Problema = { code: string; detail: string };
const corpo = async <T>(res: Response) => (await res.json()) as T;
const ITENS = ['15/12 COMPER 45,90', '09/12 DROGARIA 12,50'];
const TOTAL = '58,40';
/** `/ID` fixo: o mesmo PDF gera os mesmos bytes (mesmo hash) em qualquer cartão. */
const ID_PDF = 'pdf-excluir-substituir';
const PDF_P = () => pdfDeFatura(ITENS, TOTAL, { idArquivo: ID_PDF });

/** Usuário com dois cartões de crédito (o certo e o errado) e o relógio em 20/12/2026. */
async function montar() {
  const l = await montarLedger({ comCredito: false });
  l.relogio.definir(AGORA);
  const u = await l.novoUsuario('Érica Exclusão');
  const meio = async (nome: string) => {
    const r = await u.pedir('POST', '/meios-pagamento', {
      nome,
      tipo: 'CREDITO',
      diaFechamento: 31,
      diaVencimento: 7,
      emissor: 'C6',
    });
    expect(r.status).toBe(201);
    return (await corpo<{ id: number }>(r)).id;
  };
  const certo = await meio('C6 crédito');
  const errado = await meio('Nubank crédito');
  const lancar = async (estabelecimento: string, valor: number, data: string, meioId = certo) => {
    const r = await u.pedir('POST', '/lancamentos', {
      valor,
      estabelecimento,
      data,
      meioPagamentoId: meioId,
      responsavelId: u.titular,
      confirmarDuplicidade: true,
    });
    expect(r.status).toBe(201);
    return (await corpo<{ id: number }>(r)).id;
  };
  const importar = (meioId: number, extra: { substituir?: boolean; itens?: string[]; total?: string } = {}) =>
    u.pedir(
      'POST',
      '/faturas/importar',
      formularioDaFatura(pdfDeFatura(extra.itens ?? ITENS, extra.total ?? TOTAL, { idArquivo: ID_PDF }), {
        meioPagamentoId: meioId,
        ...(extra.substituir === undefined ? {} : { substituir: extra.substituir }),
      }),
    );
  const lancamento = async (id: number) => corpo<LancamentoDto>(await u.pedir('GET', `/lancamentos/${id}`));
  const cc = (cx: Conexao, uid: number) => criarConsultaCadastros(criarRepositoriosRegistry(cx, uid));
  const depsReais = () => {
    const ledger = criarModuloLedger({ pool: l.pool, relogio: l.relogio, consultaCadastros: cc });
    return criarDepsStatement({
      relogio: l.relogio,
      consultaCadastros: cc,
      lancamentoGateway: ledger.lancamentoGateway,
    });
  };
  const ctx = { usuarioId: u.u.id, papel: 'USER' as const, requestId: 'teste' };
  return { l, u, certo, errado, lancar, importar, lancamento, depsReais, ctx };
}

async function esperarProblema(res: Response, status: number, code: string): Promise<Problema> {
  expect(res.status).toBe(status);
  const p = await corpo<Problema>(res);
  expect(p.code).toBe(code);
  return p;
}

/** Repositório real com um método embrulhado. */
function comRepo(
  deps: DepsStatement<Conexao>,
  troca: (repo: ReturnType<DepsStatement<Conexao>['faturas']>) => Record<string, unknown>,
): DepsStatement<Conexao> {
  return {
    ...deps,
    faturas: (cx, uid) => {
      const repo = deps.faturas(cx, uid);
      return Object.assign(Object.create(Object.getPrototypeOf(repo)), repo, troca(repo));
    },
  };
}

describe('excluir fatura importada no cartão errado (DELETE /faturas/:id)', () => {
  test('aberta: 204, desmarca os conferidos, lançamentos ficam; o mesmo PDF entra no cartão certo', async () => {
    const m = await montar();
    const comper = await m.lancar('Comper', 4590, '2026-12-15', m.errado);
    const r = await m.importar(m.errado);
    expect(r.status).toBe(201);
    const c = await corpo<ConferenciaDto>(r);
    expect((await m.lancamento(comper)).conferido).toBe(true);

    // No cartão certo, o mesmo PDF ainda é "já importado".
    await esperarProblema(await m.importar(m.certo), 409, 'FATURA_JA_IMPORTADA');

    const del = await m.u.pedir('DELETE', `/faturas/${c.fatura.id}`);
    expect(del.status).toBe(204);
    expect((await m.u.pedir('GET', `/faturas/${c.fatura.id}`)).status).toBe(404);
    expect(await m.lancamento(comper)).toMatchObject({ id: comper, conferido: false });
    expect(
      await m.l.contar('SELECT COUNT(*) AS n FROM fatura_item WHERE fatura_id = :id', { id: c.fatura.id }),
    ).toBe(0);
    // Repetir: 404.
    await esperarProblema(
      await m.u.pedir('DELETE', `/faturas/${c.fatura.id}`),
      404,
      'RECURSO_NAO_ENCONTRADO',
    );

    const certa = await m.importar(m.certo);
    expect(certa.status).toBe(201);
    expect((await corpo<ConferenciaDto>(certa)).fatura.meioPagamento.id).toBe(m.certo);
  });

  test('fechada: 409 FATURA_JA_FECHADA e nada muda', async () => {
    const m = await montar();
    await m.lancar('Comper', 4590, '2026-12-15');
    await m.lancar('Drogaria', 1250, '2026-12-09');
    const c = await corpo<ConferenciaDto>(await m.importar(m.certo));
    expect((await m.u.pedir('POST', `/faturas/${c.fatura.id}/fechar`, {})).status).toBe(200);
    await esperarProblema(await m.u.pedir('DELETE', `/faturas/${c.fatura.id}`), 409, 'FATURA_JA_FECHADA');
    expect((await m.u.pedir('GET', `/faturas/${c.fatura.id}`)).status).toBe(200);
  });

  test('RNF-20: falha depois de desmarcar os conferidos desfaz tudo (fatura, itens e conferido voltam)', async () => {
    const m = await montar();
    const comper = await m.lancar('Comper', 4590, '2026-12-15');
    const c = await corpo<ConferenciaDto>(await m.importar(m.certo));
    expect((await m.lancamento(comper)).conferido).toBe(true);
    const deps = comRepo(m.depsReais(), (repo) => ({
      excluir: async (id: number) => {
        await repo.excluir(id);
        throw new Error('falha simulada depois de excluir');
      },
    }));
    await expect(
      new ExcluirFatura(new UnitOfWorkOracle(m.l.pool), deps).rodar({ faturaId: c.fatura.id }, m.ctx),
    ).rejects.toThrow('falha simulada');
    expect((await m.lancamento(comper)).conferido).toBe(true);
    const lida = await corpo<ConferenciaDto>(await m.u.pedir('GET', `/faturas/${c.fatura.id}`));
    expect(lida.itens).toHaveLength(2);
  });
});

describe('substituir: só itens CONFERIDO desmarcam e o rollback reverte (RN-FAT-01, RN-FAT-14)', () => {
  test('sugestão PROVAVEL não apaga o conferido vindo de outro lugar (planilha)', async () => {
    const m = await montar();
    const comper = await m.lancar('Comper', 4590, '2026-12-09'); // a 6 dias → PROVAVEL
    await consultar(
      m.l.pool,
      `UPDATE lancamento SET conferido = 1, conferido_em = SYSTIMESTAMP WHERE id = :id`,
      {
        id: comper,
      },
    );
    const c = await corpo<ConferenciaDto>(await m.importar(m.certo));
    expect(c.itens.find((i) => i.descricao === 'COMPER')?.status).toBe('PROVAVEL');
    const r = await m.importar(m.certo, { substituir: true, itens: ['15/12 COMPER 45,90'], total: '45,90' });
    expect(r.status).toBe(201);
    expect((await m.lancamento(comper)).conferido).toBe(true);
  });

  test('RNF-20: falha depois de remover os itens no substituir reverte o conferido desmarcado', async () => {
    const m = await montar();
    const comper = await m.lancar('Comper', 4590, '2026-12-15');
    const c = await corpo<ConferenciaDto>(await m.importar(m.certo));
    expect((await m.lancamento(comper)).conferido).toBe(true);
    const deps = comRepo(m.depsReais(), (repo) => ({
      inserirItens: async (...a: Parameters<typeof repo.inserirItens>) => {
        await repo.inserirItens(...a);
        throw new Error('falha simulada depois de inserir');
      },
    }));
    const caso = new ImportarFatura(new UnitOfWorkOracle(m.l.pool), deps);
    await expect(
      caso.rodar(
        {
          bytes: pdfDeFatura(['15/12 COMPER 45,90'], '45,90', { idArquivo: 'outro' }),
          meioPagamentoId: m.certo,
          competencia: Competencia.de(2026, 12),
          substituir: true,
        },
        m.ctx,
      ),
    ).rejects.toThrow('falha simulada');
    expect((await m.lancamento(comper)).conferido).toBe(true);
    const lida = await corpo<ConferenciaDto>(await m.u.pedir('GET', `/faturas/${c.fatura.id}`));
    expect(lida.itens).toHaveLength(2);
  });
});

describe('corrida de hash (ORA-00001 de UQ_FATURA_HASH) → FATURA_JA_IMPORTADA com a data', () => {
  /** Simula a corrida: a checagem prévia do hash não vê a outra fatura (ainda não comitada). */
  const semVerHash = (deps: DepsStatement<Conexao>) => {
    let chamadas = 0;
    return comRepo(deps, (repo) => ({
      buscarPorHash: async (hash: string) => (++chamadas <= 2 ? null : repo.buscarPorHash(hash)),
    }));
  };

  test('substituirCabecalho com o hash de outra fatura → 409 com a data, não 500', async () => {
    const m = await montar();
    // Fatura de outro cartão com o PDF P; fatura do cartão certo com outro PDF.
    expect((await m.importar(m.errado)).status).toBe(201);
    expect((await m.importar(m.certo, { itens: ['15/12 COMPER 45,90'], total: '45,90' })).status).toBe(201);
    const caso = new ImportarFatura(new UnitOfWorkOracle(m.l.pool), semVerHash(m.depsReais()));
    const r = await caso.rodar(
      {
        bytes: PDF_P(),
        meioPagamentoId: m.certo,
        competencia: Competencia.de(2026, 12),
        substituir: true,
      },
      m.ctx,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.erro.code).toBe('FATURA_JA_IMPORTADA');
      expect(r.erro.message).toBe('Este PDF já foi importado em 20/12/2026.');
    }
  });

  test('criar com o hash de outra fatura → 409 com a data', async () => {
    const m = await montar();
    expect((await m.importar(m.errado)).status).toBe(201);
    const caso = new ImportarFatura(new UnitOfWorkOracle(m.l.pool), semVerHash(m.depsReais()));
    const r = await caso.rodar(
      {
        bytes: PDF_P(),
        meioPagamentoId: m.certo,
        competencia: Competencia.de(2026, 12),
        substituir: false,
      },
      m.ctx,
    );
    expect(!r.ok && r.erro.message).toBe('Este PDF já foi importado em 20/12/2026.');
  });
});
