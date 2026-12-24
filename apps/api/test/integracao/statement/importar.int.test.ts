import { describe, expect, test } from 'bun:test';
import { Writable } from 'node:stream';
import type { ConferenciaDto, ListaFaturasDto } from '@extrato/shared';
import type { Logger } from 'pino';
import { criarLogger } from '../../../src/infra/logger';
import type { Conexao } from '../../../src/infra/postgres/conexao';
import { UnitOfWorkPostgres } from '../../../src/infra/postgres/unit-of-work';
import { criarModuloLedger } from '../../../src/modules/ledger/composicao';
import { criarConsultaCadastros } from '../../../src/modules/registry/application/consulta-cadastros';
import { criarRepositoriosRegistry } from '../../../src/modules/registry/infra/repositorios-postgres';
import type { DepsStatement } from '../../../src/modules/statement/application/deps';
import { ImportarFatura } from '../../../src/modules/statement/application/importar-fatura';
import { criarDepsStatement } from '../../../src/modules/statement/composicao';
import { Competencia } from '../../../src/shared-kernel';
import { formularioDaFatura, ITENS_FATURA_DEZEMBRO, pdfDeFatura } from '../../support/fatura';
import { montarLedger } from '../../support/ledger-http';
import { gerarPdfSintetico } from '../../support/pdf-sintetico';
import { executar } from '../../support/postgres';

const AGORA = '2026-12-20T15:00:00Z';
type Problema = { code: string; detail: string; faturaId?: number };
const corpo = async <T>(res: Response) => (await res.json()) as T;

/** Usuário com o meio "C6 crédito" (fechamento 31) e o relógio em 20/12/2026. */
async function montar(opcoes: { logger?: Logger } = {}) {
  const l = await montarLedger({ comCredito: false, ...(opcoes.logger ? { logger: opcoes.logger } : {}) });
  l.relogio.definir(AGORA);
  const u = await l.novoUsuario('Fátima Fatura');
  const res = await u.pedir('POST', '/meios-pagamento', {
    nome: 'C6 crédito',
    tipo: 'CREDITO',
    diaFechamento: 31,
    diaVencimento: 7,
    emissor: 'C6',
  });
  expect(res.status).toBe(201);
  const credito = (await corpo<{ id: number }>(res)).id;

  async function lancar(estabelecimento: string, valor: number, data: string): Promise<number> {
    const r = await u.pedir('POST', '/lancamentos', {
      valor,
      estabelecimento,
      data,
      meioPagamentoId: credito,
      responsavelId: u.titular,
    });
    expect(r.status).toBe(201);
    return (await corpo<{ id: number }>(r)).id;
  }
  const importar = (bytes: Uint8Array | Blob | null, extra: Record<string, unknown> = {}, nome?: string) =>
    u.pedir(
      'POST',
      '/faturas/importar',
      formularioDaFatura(bytes, { meioPagamentoId: credito, ...extra }, nome),
    );
  const contar = (sql: string) => l.contar(sql, { u: u.u.id });
  const faturas = () => contar('SELECT COUNT(*) AS n FROM fatura WHERE usuario_id = :u');
  const itens = () => contar('SELECT COUNT(*) AS n FROM fatura_item WHERE usuario_id = :u');
  const conferido = async (id: number) =>
    (await l.contar('SELECT conferido AS n FROM lancamento WHERE id = :id AND usuario_id = :u', {
      id,
      u: u.u.id,
    })) === 1;
  return { l, u, credito, lancar, importar, faturas, itens, conferido };
}

async function esperarProblema(res: Response, status: number, code: string): Promise<Problema> {
  expect(res.status).toBe(status);
  const p = await corpo<Problema>(res);
  expect(p.code).toBe(code);
  return p;
}

describe('importação do PDF da fatura (HU-18, UC-10, RN-FAT-01..03/18)', () => {
  test('HU-18 #1 / HU-19 #7 / RN-FAT-14: extrai, casa e abre a conferência; o Comper fica conferido', async () => {
    const m = await montar();
    const comper = await m.lancar('Comper', 4590, '2026-12-15');
    const drogaria = await m.lancar('Drogaria', 750, '2026-12-09');
    const res = await m.importar(pdfDeFatura());
    expect(res.status).toBe(201);
    const c = await corpo<ConferenciaDto>(res);
    expect(c.contagem).toEqual({
      PENDENTE: 0,
      CONFERIDO: 1,
      PROVAVEL: 0,
      DIVERGENTE: 1,
      SO_NA_FATURA: 1,
      DUPLICADO: 0,
      IGNORADO: 2,
    });
    expect(c.fatura).toMatchObject({
      meioPagamento: { id: m.credito, nome: 'C6 crédito' },
      competencia: '2026-12',
      status: 'EM_CONFERENCIA',
      totalFatura: 7891,
      totalLancado: 5340,
      diferenca: 2551,
      diferencaExtracao: 0,
      pendencias: 2,
      fechadaEm: null,
    });
    expect(c.itens.map((i) => [i.ordem, i.descricao, i.valor, i.status])).toEqual([
      [1, 'COMPER', 4590, 'CONFERIDO'],
      [2, 'DROGARIA', 1250, 'DIVERGENTE'],
      [3, 'FOOD TO SAVE', 2051, 'SO_NA_FATURA'],
      [4, 'PAGAMENTO RECEBIDO', -10000, 'IGNORADO'],
      [5, 'SALDO ANTERIOR', 10000, 'IGNORADO'],
    ]);
    const div = c.itens[1];
    expect(div?.lancamento?.id).toBe(drogaria);
    expect(div?.diferencaValor).toBe(500);
    expect(div?.diferencaDias).toBe(0);
    expect(c.itens[0]?.lancamento).toMatchObject({ id: comper, conferido: true });
    expect(c.naoApareceram).toEqual([]);
    expect(await m.conferido(comper)).toBe(true);
    expect(await m.conferido(drogaria)).toBe(false);

    // RN-FAT-18: nenhuma coluna de fatura/fatura_item é binária (bytea ou large object) (o PDF não é guardado).
    const binarias = await m.l.contar(
      `SELECT COUNT(*) AS n FROM information_schema.columns
        WHERE table_name IN ('fatura', 'fatura_item') AND data_type IN ('bytea', 'oid')`,
    );
    expect(binarias).toBe(0);

    // GET /faturas/:id devolve a mesma conferência; GET /faturas lista o resumo.
    const lida = await m.u.pedir('GET', `/faturas/${c.fatura.id}`);
    expect(lida.status).toBe(200);
    expect(await corpo<ConferenciaDto>(lida)).toEqual(c);
    const lista = await corpo<ListaFaturasDto>(await m.u.pedir('GET', '/faturas'));
    expect(lista.itens).toEqual([
      {
        id: c.fatura.id,
        meioPagamento: { id: m.credito, nome: 'C6 crédito' },
        competencia: '2026-12',
        status: 'EM_CONFERENCIA',
        totalFatura: 7891,
        totalLancado: 5340,
        diferenca: 2551,
        pendencias: 2,
        importadaEm: c.fatura.importadaEm,
        fechadaEm: null,
      },
    ]);
  });

  test('HU-18 #4 / RN-FAT-03: total impresso diferente da soma abre com a diferença', async () => {
    const m = await montar();
    const res = await m.importar(pdfDeFatura(ITENS_FATURA_DEZEMBRO, '80,00'));
    expect(res.status).toBe(201);
    expect((await corpo<ConferenciaDto>(res)).fatura).toMatchObject({
      totalFatura: 8000,
      diferencaExtracao: 109,
    });
  });

  test('HU-18 #2 / RN-FAT-02: reenviar o mesmo PDF responde 409 e não cria outra fatura', async () => {
    const m = await montar();
    const bytes = pdfDeFatura();
    const primeira = await corpo<ConferenciaDto>(await m.importar(bytes));
    const p = await esperarProblema(await m.importar(bytes), 409, 'FATURA_JA_IMPORTADA');
    expect(p.detail).toBe('Este PDF já foi importado em 20/12/2026.');
    expect(p.faturaId).toBe(primeira.fatura.id);
    // Mesmo com substituir=true e outra competência: o hash é único por usuário.
    await esperarProblema(
      await m.importar(bytes, { substituir: true, competencia: '2027-01' }),
      409,
      'FATURA_JA_IMPORTADA',
    );
    expect(await m.faturas()).toBe(1);
  });

  test('UC-10 A3 / RN-FAT-01: outro PDF da mesma competência pede confirmação e substitui os itens', async () => {
    const m = await montar();
    const comper = await m.lancar('Comper', 4590, '2026-12-15');
    const primeira = await corpo<ConferenciaDto>(await m.importar(pdfDeFatura()));
    expect(await m.conferido(comper)).toBe(true);
    const outro = pdfDeFatura(['20/12 LOJA NOVA 30,00'], '30,00');

    const p = await esperarProblema(await m.importar(outro), 409, 'FATURA_EXISTENTE');
    expect(p.faturaId).toBe(primeira.fatura.id);
    expect(await m.itens()).toBe(5);

    const res = await m.importar(outro, { substituir: true });
    expect(res.status).toBe(201);
    const c = await corpo<ConferenciaDto>(res);
    expect(c.fatura.id).toBe(primeira.fatura.id);
    expect(c.fatura.totalFatura).toBe(3000);
    expect(c.itens.map((i) => [i.descricao, i.status])).toEqual([['LOJA NOVA', 'SO_NA_FATURA']]);
    expect(c.naoApareceram.map((x) => x.id)).toEqual([comper]);
    expect(await m.conferido(comper)).toBe(false);
    expect(await m.faturas()).toBe(1);
    expect(await m.itens()).toBe(1);
  });

  test('fatura fechada da competência: 409 FATURA_JA_FECHADA mesmo com substituir', async () => {
    const m = await montar();
    const primeira = await corpo<ConferenciaDto>(await m.importar(pdfDeFatura()));
    await executar(
      m.l.pool,
      `UPDATE fatura SET status = 'FECHADA', fechada_em = now() WHERE id = :id AND usuario_id = :u`,
      { id: primeira.fatura.id, u: m.u.u.id },
    );
    const outro = pdfDeFatura(['20/12 LOJA NOVA 30,00'], '30,00');
    await esperarProblema(await m.importar(outro, { substituir: true }), 409, 'FATURA_JA_FECHADA');
    expect(await m.itens()).toBe(5);
  });

  test('HU-18 #3: PDF com senha sem a senha → 422 PDF_COM_SENHA; com a senha → 201', async () => {
    const m = await montar();
    const bytes = pdfDeFatura(ITENS_FATURA_DEZEMBRO, '78,91', { senha: 'segredo' });
    await esperarProblema(await m.importar(bytes), 422, 'PDF_COM_SENHA');
    await esperarProblema(await m.importar(bytes, { senha: 'errada' }), 422, 'SENHA_PDF_INCORRETA');
    expect(await m.faturas()).toBe(0);
    const res = await m.importar(bytes, { senha: 'segredo' });
    expect(res.status).toBe(201);
    expect((await corpo<ConferenciaDto>(res)).itens).toHaveLength(5);
  });

  test('HU-18 #5: layout não reconhecido → 422 FATURA_NAO_RECONHECIDA e nada gravado', async () => {
    const m = await montar();
    const bytes = gerarPdfSintetico({ paginas: [['Fatura do cartão', ...ITENS_FATURA_DEZEMBRO]] });
    const p = await esperarProblema(await m.importar(bytes), 422, 'FATURA_NAO_RECONHECIDA');
    expect(p.detail).toBe('Não foi possível ler os itens desta fatura. Nada foi enviado a terceiros.');
    expect(await m.faturas()).toBe(0);
  });

  test('meio que não é crédito → 422 MEIO_NAO_E_CREDITO; campos inválidos → 400', async () => {
    const m = await montar();
    const bytes = pdfDeFatura();
    const res = await m.u.pedir(
      'POST',
      '/faturas/importar',
      formularioDaFatura(bytes, { meioPagamentoId: m.u.contaPropria }),
    );
    await esperarProblema(res, 422, 'MEIO_NAO_E_CREDITO');
    for (const extra of [{ competencia: '2026-13' }, { substituir: 'talvez' }, { meioPagamentoId: 'x' }]) {
      await esperarProblema(await m.importar(bytes, extra), 400, 'ENTRADA_INVALIDA');
    }
    expect(await m.faturas()).toBe(0);
  });

  describe('Review Focus 3: limites e log sem conteúdo', () => {
    async function comLogCapturado() {
      const linhas: string[] = [];
      const destino = new Writable({
        write(chunk, _enc, feito) {
          linhas.push(...String(chunk).split('\n').filter(Boolean));
          feito();
        },
      });
      const m = await montar({ logger: criarLogger('debug', destino) });
      return { m, linhas };
    }
    const NOME = 'fatura-nubank-dezembro-secreta.pdf';

    function esperarLogLimpo(linhas: string[]) {
      expect(linhas.length).toBeGreaterThan(0);
      for (const linha of linhas) {
        const { request_id: _r, time: _t, pid: _p, hostname: _h, ...resto } = JSON.parse(linha);
        const texto = JSON.stringify(resto);
        for (const proibido of ['COMPER', 'Comper', '45,90', '4590', '45.9', 'segredo', NOME, 'DROGARIA']) {
          expect(texto).not.toContain(proibido);
        }
      }
    }

    test('importação bem-sucedida (com senha): o log só tem contagens', async () => {
      const { m, linhas } = await comLogCapturado();
      await m.lancar('Comper', 4590, '2026-12-15');
      linhas.length = 0;
      const bytes = pdfDeFatura(ITENS_FATURA_DEZEMBRO, '78,91', { senha: 'segredo' });
      const res = await m.importar(bytes, { senha: 'segredo' }, NOME);
      expect(res.status).toBe(201);
      esperarLogLimpo(linhas);
      expect(linhas.some((x) => x.includes('"fatura":{"itens":5,"conferidos":1,"pendencias":2}'))).toBe(true);
    });

    const casos: [string, () => Blob | Uint8Array | null, number, string][] = [
      ['corpo de 11 MB', () => new Blob([new Uint8Array(11 * 1024 * 1024)]), 413, 'PDF_MUITO_GRANDE'],
      [
        '.txt renomeado para .pdf',
        () => new TextEncoder().encode('15/12 COMPER 45,90\nTotal da fatura 45,90'),
        422,
        'PDF_INVALIDO',
      ],
      ['sem arquivo', () => null, 422, 'PDF_INVALIDO'],
    ];
    for (const [nome, gerar, status, code] of casos) {
      test(`${nome} → ${status} ${code}, nada gravado, log limpo`, async () => {
        const { m, linhas } = await comLogCapturado();
        const antes = await m.l.contar('SELECT COUNT(*) AS n FROM fatura');
        linhas.length = 0;
        await esperarProblema(await m.importar(gerar(), { senha: 'segredo' }, NOME), status, code);
        expect(await m.l.contar('SELECT COUNT(*) AS n FROM fatura')).toBe(antes);
        esperarLogLimpo(linhas);
      });
    }

    test('PDF de 10 MB + 1 byte (corpo abaixo do bodyLimit) → 413 PDF_MUITO_GRANDE', async () => {
      const { m } = await comLogCapturado();
      const grande = new Uint8Array(10 * 1024 * 1024 + 1);
      grande.set(new TextEncoder().encode('%PDF-1.4\n'));
      await esperarProblema(await m.importar(grande), 413, 'PDF_MUITO_GRANDE');
      expect(await m.faturas()).toBe(0);
    });
  });

  test('Review Focus 4: duas importações simultâneas do mesmo PDF → uma 201 e outra 409 com o id da primeira', async () => {
    const m = await montar();
    const bytes = pdfDeFatura();
    const naOutra = await m.u.pedirNaOutraInstancia();
    const respostas = await Promise.all([
      m.importar(bytes),
      naOutra('POST', '/faturas/importar', formularioDaFatura(bytes, { meioPagamentoId: m.credito })),
    ]);
    const criada = respostas.find((r) => r.status === 201);
    const recusada = respostas.find((r) => r.status === 409);
    expect(criada).toBeDefined();
    expect(recusada).toBeDefined();
    const c = await corpo<ConferenciaDto>(criada as Response);
    const p = await corpo<Problema>(recusada as Response);
    expect(p.code).toBe('FATURA_JA_IMPORTADA');
    expect(p.faturaId).toBe(c.fatura.id);
    expect(await m.faturas()).toBe(1);
  });

  test('RNF-20: falha ao inserir os itens desfaz tudo (fatura, itens e conferido)', async () => {
    const m = await montar();
    const comper = await m.lancar('Comper', 4590, '2026-12-15');
    const cc = (cx: Conexao, u: number) => criarConsultaCadastros(criarRepositoriosRegistry(cx, u));
    const ledger = criarModuloLedger({ pool: m.l.pool, relogio: m.l.relogio, consultaCadastros: cc });
    const reais = criarDepsStatement({
      relogio: m.l.relogio,
      consultaCadastros: cc,
      lancamentoGateway: ledger.lancamentoGateway,
    });
    const deps: DepsStatement<Conexao> = {
      ...reais,
      faturas: (cx, u) => {
        const repo = reais.faturas(cx, u);
        return Object.assign(Object.create(Object.getPrototypeOf(repo)), repo, {
          inserirItens: async (id: number, itens: Parameters<typeof repo.inserirItens>[1]) => {
            await repo.inserirItens(id, itens);
            throw new Error('falha simulada depois de inserir os itens');
          },
        });
      },
    };
    const caso = new ImportarFatura(new UnitOfWorkPostgres(m.l.pool), deps);
    await expect(
      caso.rodar(
        {
          bytes: pdfDeFatura(),
          meioPagamentoId: m.credito,
          competencia: Competencia.de(2026, 12),
          substituir: false,
        },
        { usuarioId: m.u.u.id, papel: 'USER', requestId: 'teste-rollback' },
      ),
    ).rejects.toThrow('falha simulada');
    expect(await m.faturas()).toBe(0);
    expect(await m.itens()).toBe(0);
    expect(await m.conferido(comper)).toBe(false);
  });
});

describe('RNF-08: limite da importação de PDF', () => {
  test('6 importações por minuto por usuário; a 7ª responde 429 MUITAS_REQUISICOES; outro usuário segue livre', async () => {
    const m = await montar();
    const lixo = () => new TextEncoder().encode('%PDF-1.4\nlixo');
    for (let i = 0; i < 6; i++) await esperarProblema(await m.importar(lixo()), 422, 'PDF_INVALIDO');
    const bloqueada = await m.importar(lixo());
    await esperarProblema(bloqueada, 429, 'MUITAS_REQUISICOES');
    expect(Number(bloqueada.headers.get('Retry-After'))).toBeGreaterThan(0);
    // Outras rotas do mesmo usuário continuam (o limite é só da importação).
    expect((await m.u.pedir('GET', '/faturas')).status).toBe(200);
    const outro = await m.l.novoUsuario('Outro Importador');
    const r = await outro.pedir(
      'POST',
      '/faturas/importar',
      formularioDaFatura(lixo(), { meioPagamentoId: m.credito }),
    );
    // Não é 429: o cartão é de outro usuário (404), mas o limite dele está intacto.
    await esperarProblema(r, 404, 'RECURSO_NAO_ENCONTRADO');
  });
});
