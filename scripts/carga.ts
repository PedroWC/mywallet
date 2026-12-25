/**
 * `bun run carga`: teste de carga leve (T2-O6, RNF-12, M-09). Sobe um PostgreSQL descartável e a API real em outro
 * processo, semeia 20 mil lançamentos (`CARGA_LANCAMENTOS` muda, de 1.000 a 200.000), todos vinculados às faturas de 3
 * meios de pagamento, e mede p50, p95 e p99 de cada leitura, de logins simultâneos e de leituras enquanto há logins.
 * Sai com 1 se houver resposta inesperada ou se o p95 de alguma leitura passar de 300 ms.
 * Fora da CI de propósito: o número depende da máquina.
 */
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { consultar, executar, obterBancoDeTeste, pararBancoDeTeste } from '../apps/api/test/support/postgres';
import { criarUsuarioDeTeste } from '../apps/api/test/support/usuarios';

const PORTA = 3101;
const API = `http://localhost:${PORTA}/api/v1`;
const META_P95_MS = 300;
const COMPETENCIA = '2026-06';
const POR_PAGINA = 50;

/** Entrada de fora: inválida, o comando nem começa. */
function lancamentosPedidos(): number {
  const texto = process.env.CARGA_LANCAMENTOS ?? '20000';
  const n = /^\d+$/.test(texto) ? Number(texto) : Number.NaN;
  if (!(n >= 1_000 && n <= 200_000)) {
    console.error('CARGA_LANCAMENTOS deve ser um inteiro de 1000 a 200000.');
    process.exit(1);
  }
  return n;
}
const LANCAMENTOS = lancamentosPedidos();

/** Cada leitura é medida sozinha: a média de todas esconderia uma lenta. */
const leituras = (ultimaPagina: number, responsavelId: number) => [
  `/lancamentos?competencia=${COMPETENCIA}`,
  `/lancamentos?competencia=${COMPETENCIA}&pagina=${ultimaPagina}`,
  '/lancamentos/sugestoes?prefixo=lo',
  `/mes/resumo?competencia=${COMPETENCIA}`,
  '/faturas',
  '/relatorios/anual?ano=2026',
  '/relatorios/anual/categorias?ano=2026',
  '/projecao',
  '/a-receber',
  `/a-receber/${responsavelId}`,
];

type Medida = { tempos: number[]; erros: number };

/** `total` chamadas com até `simultaneas` em voo; cada `chamar` devolve se a resposta foi a esperada. */
async function medir(
  total: number,
  simultaneas: number,
  chamar: (i: number) => Promise<boolean>,
): Promise<Medida> {
  const tempos: number[] = [];
  let erros = 0;
  let proxima = 0;
  await Promise.all(
    Array.from({ length: simultaneas }, async () => {
      while (proxima < total) {
        const i = proxima++;
        const inicio = performance.now();
        const certo = await chamar(i).catch(() => false);
        tempos.push(performance.now() - inicio);
        if (!certo) erros++;
      }
    }),
  );
  return { tempos: tempos.sort((a, b) => a - b), erros };
}

const percentil = (tempos: number[], p: number) => tempos[Math.ceil(tempos.length * p) - 1] ?? 0;

function relatar(nome: string, m: Medida): number {
  const [p50, p95, p99] = [0.5, 0.95, 0.99].map((p) => Math.round(percentil(m.tempos, p))) as [
    number,
    number,
    number,
  ];
  console.log(
    `${nome.padEnd(52)} n=${String(m.tempos.length).padStart(4)}  p50=${p50} ms  p95=${p95} ms  p99=${p99} ms  erros=${m.erros}`,
  );
  return p95;
}

type Semeado = { url: string; credenciais: { email: string; senha: string }; leituras: string[] };

async function semear(): Promise<Semeado> {
  const { url, pool } = await obterBancoDeTeste();
  const u = await criarUsuarioDeTeste(pool);
  await executar(
    pool,
    `INSERT INTO meio_pagamento (usuario_id, nome, tipo)
     SELECT :u::integer, 'Conta da carga ' || g, 'DEBITO' FROM generate_series(1, 3) AS g`,
    { u: u.id },
  );
  await executar(
    pool,
    `INSERT INTO responsavel (usuario_id, nome) VALUES (:u::integer, 'Titular da carga'), (:u::integer, 'Outra pessoa')`,
    { u: u.id },
  );
  await executar(
    pool,
    `INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, estabelecimento,
       estabelecimento_normalizado, valor, meio_pagamento_id, responsavel_id)
     SELECT :u::integer, 'DESPESA', DATE '2025-01-01' + MOD(g, 700),
       date_trunc('month', DATE '2025-01-01' + MOD(g, 700))::date,
       'Loja ' || MOD(g, 300), 'loja ' || MOD(g, 300), 12.34,
       (SELECT id FROM meio_pagamento WHERE usuario_id = :u::integer ORDER BY id LIMIT 1 OFFSET MOD(g, 3)),
       (SELECT id FROM responsavel WHERE usuario_id = :u::integer ORDER BY id
         LIMIT 1 OFFSET CASE WHEN MOD(g, 10) = 0 THEN 1 ELSE 0 END)
     FROM generate_series(1, :n::integer) AS g`,
    { u: u.id, n: LANCAMENTOS },
  );
  await executar(
    pool,
    `INSERT INTO fatura (usuario_id, meio_pagamento_id, competencia, total_fatura, metodo_extracao, hash_arquivo)
     SELECT usuario_id, meio_pagamento_id, competencia, SUM(valor), 'PARSER',
       repeat(md5(meio_pagamento_id || '-' || competencia), 2)
     FROM lancamento WHERE usuario_id = :u::integer
     GROUP BY usuario_id, meio_pagamento_id, competencia`,
    { u: u.id },
  );
  await executar(
    pool,
    `INSERT INTO fatura_item (usuario_id, fatura_id, ordem, data_item, descricao_original,
       descricao_normalizada, valor, lancamento_id, status)
     SELECT f.usuario_id, f.id, row_number() OVER (PARTITION BY f.id ORDER BY l.id), l.data_lancamento,
       l.estabelecimento, l.estabelecimento_normalizado, l.valor, l.id, 'CONFERIDO'
     FROM fatura f
     JOIN lancamento l ON l.usuario_id = f.usuario_id AND l.meio_pagamento_id = f.meio_pagamento_id
       AND l.competencia = f.competencia
     WHERE f.usuario_id = :u::integer`,
    { u: u.id },
  );
  await executar(pool, 'ANALYZE', {});
  const [l] = await consultar<{ NO_MES: number; OUTRA_PESSOA: number }>(
    pool,
    `SELECT count(*)::int AS no_mes,
       (SELECT max(id) FROM responsavel WHERE usuario_id = :u::integer) AS outra_pessoa
     FROM lancamento WHERE usuario_id = :u::integer AND competencia = :c::date`,
    { u: u.id, c: `${COMPETENCIA}-01` },
  );
  if (!l) throw new Error('A semeadura não gravou lançamentos.');
  return {
    url,
    credenciais: { email: u.email, senha: u.senha },
    leituras: leituras(Math.ceil(l.NO_MES / POR_PAGINA), l.OUTRA_PESSOA),
  };
}

async function main(): Promise<number> {
  let api: ReturnType<typeof Bun.spawn> | undefined;
  try {
    const { url, credenciais, leituras: caminhos } = await semear();
    console.log(`${LANCAMENTOS} lançamentos em uma conta.`);
    api = Bun.spawn([process.execPath, '--no-env-file', 'apps/api/src/main.ts'], {
      cwd: join(import.meta.dir, '..'),
      env: {
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        DATABASE_URL: url,
        JWT_SECRET: randomBytes(36).toString('base64url'),
        NODE_ENV: 'test',
        LIMITE_LOGIN_TESTE: '100000',
        LIMITE_REQUISICOES_TESTE: '100000',
        PORT: String(PORTA),
        LOG_LEVEL: 'error',
      },
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    const limite = Date.now() + 60_000;
    while (
      !(await fetch(`http://localhost:${PORTA}/ready`)
        .then((r) => r.ok)
        .catch(() => false))
    ) {
      if (api.exitCode !== null || Date.now() > limite) throw new Error('A API não ficou pronta.');
      await Bun.sleep(200);
    }

    const entrar = () =>
      fetch(`${API}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'X-Real-IP': '192.0.2.10' },
        body: JSON.stringify(credenciais),
      });
    const { accessToken } = (await (await entrar()).json()) as { accessToken: string };
    const lerDe = async (caminho: string) => {
      const r = await fetch(`${API}${caminho}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      await r.arrayBuffer();
      return r.status === 200;
    };
    const ler = (i: number) => lerDe(caminhos[i % caminhos.length] as string);
    const login = async () => {
      const r = await entrar();
      await r.arrayBuffer();
      return r.status === 200;
    };

    await medir(40, 4, ler); // aquecimento: conexões e cache do banco
    let p95 = 0;
    let errosDeLeitura = 0;
    for (const caminho of caminhos) {
      const m = await medir(100, 10, () => lerDe(caminho));
      p95 = Math.max(p95, relatar(caminho, m));
      errosDeLeitura += m.erros;
    }
    const logins = await medir(50, 50, login);
    relatar('Login, 50 simultâneos no mesmo e-mail (M-09)', logins);
    const pico = await medir(200, 200, login);
    relatar('Login, 200 simultâneos (fila do pool e do contador)', pico);
    const [misto, loginsNoMisto] = await Promise.all([medir(300, 10, ler), medir(50, 10, login)]);
    const p95Misto = relatar('Leitura durante 10 logins simultâneos', misto);
    relatar('Login durante as leituras', loginsNoMisto);

    const erros = errosDeLeitura + logins.erros + pico.erros + misto.erros + loginsNoMisto.erros;
    if (erros > 0) console.error(`FALHOU: ${erros} resposta(s) inesperada(s).`);
    if (p95 > META_P95_MS)
      console.error(`FALHOU: p95 de ${p95} ms na leitura mais lenta (meta ${META_P95_MS} ms, RNF-12).`);
    if (p95Misto > META_P95_MS)
      console.warn(`AVISO: durante os logins o p95 de leitura foi ${p95Misto} ms (M-09).`);
    return erros > 0 || p95 > META_P95_MS ? 1 : 0;
  } catch (e) {
    console.error('carga falhou:', e instanceof Error ? e.message : e);
    return 1;
  } finally {
    api?.kill('SIGTERM');
    await api?.exited;
    await pararBancoDeTeste();
  }
}

process.exit(await main());
