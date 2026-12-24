import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { limitarTaxa } from '../../../src/infra/http/limite-de-taxa';
import { ContadorDeTaxaPostgres } from '../../../src/infra/postgres/contador-de-taxa-postgres';
import { expurgarCadastrosPendentes, expurgarLimiteDeTaxa } from '../../../src/infra/postgres/expurgo';
import { criarPool, type Pool } from '../../../src/infra/postgres/pool';
import { FalhasDeLoginPostgres } from '../../../src/modules/identity/infra/falhas-de-login-postgres';
import { consultar, emTransacao, executar, obterBancoDeTeste } from '../../support/postgres';

const unico = () => crypto.randomUUID().slice(0, 12);

/** Um "processo" da API: app e contador próprios sobre o pool dado. */
function processo(pool: Pool, chave: string, maximo = 3, agora: () => number = Date.now) {
  const app = new Hono();
  app.use(
    limitarTaxa({
      janelaMs: 60_000,
      maximo,
      chave: () => chave,
      contador: new ContadorDeTaxaPostgres(pool),
      agora,
    }),
  );
  app.get('/', (c) => c.text('ok'));
  return async () => (await app.request('/')).status;
}

describe('E2: limite de taxa em PostgreSQL', () => {
  test('T2-O6 CA-E01: dois processos dividem a mesma cota; a quarta chamada responde 429', async () => {
    const { url } = await obterBancoDeTeste();
    const [p1, p2] = [criarPool(url, { max: 1 }), criarPool(url, { max: 1 })];
    try {
      const chave = `teste:${unico()}`;
      const [a, b] = [processo(p1, chave), processo(p2, chave)];
      expect([await a(), await b(), await a(), await b()]).toEqual([200, 200, 200, 429]);
    } finally {
      await Promise.all([p1.end(), p2.end()]);
    }
  });

  test('T2-O6 CA-E01: chamadas simultâneas não perdem contagem', async () => {
    const { pool } = await obterBancoDeTeste();
    const pedir = processo(pool, `teste:${unico()}`, 5);
    const status = await Promise.all(Array.from({ length: 12 }, () => pedir()));
    expect(status.filter((s) => s === 200)).toHaveLength(5);
  });

  test('T2-O6 CA-E01: a janela vencida recomeça a contagem', async () => {
    const { pool } = await obterBancoDeTeste();
    let t = Date.parse('2026-12-01T12:00:00Z');
    const pedir = processo(pool, `teste:${unico()}`, 1, () => t);
    expect([await pedir(), await pedir()]).toEqual([200, 429]);
    t += 60_000;
    expect(await pedir()).toBe(200);
  });

  test('T2-O6 CA-E01: a chave gravada não expõe o IP nem o e-mail', async () => {
    const { pool } = await obterBancoDeTeste();
    const segredo = `${unico()}@exemplo.com`;
    await new ContadorDeTaxaPostgres(pool).somar(`cad-email:${segredo}`, 1000, Date.now());
    expect(
      await consultar(pool, 'SELECT 1 AS x FROM limite_de_taxa WHERE strpos(chave, :s) > 0', { s: segredo }),
    ).toHaveLength(0);
  });

  test('T2-O6 CA-E02: o atraso de login continua depois de a API reiniciar', async () => {
    const { url, pool } = await obterBancoDeTeste();
    const chave = `${unico()}@x.com|1.1.1.1`;
    const agora = new Date();
    await emTransacao(pool, async (cx) => {
      const f = new FalhasDeLoginPostgres(cx);
      for (let i = 0; i < 6; i++) await f.registrarFalha(chave, agora);
    });
    const outro = criarPool(url, { max: 1 }); // processo novo
    try {
      await emTransacao(outro, async (cx) => {
        const f = new FalhasDeLoginPostgres(cx);
        expect(await f.segundosRestantes(chave, agora)).toBe(4);
        expect(await f.segundosRestantes(chave, new Date(agora.getTime() + 4000))).toBe(0);
        await f.zerar(chave);
        expect(await f.segundosRestantes(chave, agora)).toBe(0);
      });
    } finally {
      await outro.end();
    }
  });

  test('T2-O1 CA-07, CA-05 (RN-USR-14): três falhas sem atraso, depois 1, 2, 4 s; uma hora sem falha recomeça; outro par não herda', async () => {
    const { pool } = await obterBancoDeTeste();
    const chave = `${unico()}@x.com|1.1.1.1`;
    const agora = new Date();
    await emTransacao(pool, async (cx) => {
      const f = new FalhasDeLoginPostgres(cx);
      const esperas: number[] = [];
      for (let i = 0; i < 6; i++) {
        await f.registrarFalha(chave, agora);
        esperas.push(await f.segundosRestantes(chave, agora));
      }
      expect(esperas).toEqual([0, 0, 0, 1, 2, 4]);
      expect(await f.segundosRestantes(`${unico()}|x`, agora)).toBe(0);
      const depois = new Date(agora.getTime() + 3_600_000);
      await f.registrarFalha(chave, depois);
      expect(await f.segundosRestantes(chave, depois)).toBe(0);
    });
  });

  test('T2-O6 CA-E03: o expurgo apaga contador e cadastro pendente vencidos há mais de 7 dias e mantém os vigentes', async () => {
    const { pool } = await obterBancoDeTeste();
    const s = unico();
    const contador = (rotulo: string, dias: number) =>
      executar(
        pool,
        'INSERT INTO limite_de_taxa (chave, inicio, total) VALUES (:c, now() - make_interval(days => :d), 1)',
        { c: `${s}:${rotulo}`, d: dias },
      );
    const pendente = (rotulo: string, dias: number) =>
      executar(
        pool,
        `INSERT INTO cadastro_pendente (email, nome, senha_hash, token_hash, versao_termos, versao_privacidade, expira_em)
         VALUES (:e, 'N', 'h', :t, '1', '1', now() - make_interval(days => :d))`,
        { e: `${rotulo}-${s}@x.com`, t: crypto.randomUUID().replaceAll('-', '').padEnd(64, '0'), d: dias },
      );
    await contador('velho', 9);
    await contador('vigente', 0);
    await pendente('velho', 8);
    await pendente('recente', 1);
    await emTransacao(pool, async (cx) => {
      expect(await expurgarLimiteDeTaxa(cx, new Date())).toBeGreaterThanOrEqual(1);
      expect(await expurgarCadastrosPendentes(cx, new Date())).toBeGreaterThanOrEqual(1);
    });
    expect(
      await consultar(pool, 'SELECT chave FROM limite_de_taxa WHERE strpos(chave, :s) > 0', { s }),
    ).toEqual([{ CHAVE: `${s}:vigente` }]);
    expect(
      await consultar(pool, 'SELECT email FROM cadastro_pendente WHERE strpos(email, :s) > 0', { s }),
    ).toEqual([{ EMAIL: `recente-${s}@x.com` }]);
  });
});
