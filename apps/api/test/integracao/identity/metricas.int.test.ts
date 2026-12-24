import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import type { MetricasDto } from '@extrato/shared';
import { aplicarMigracoes } from '../../../src/infra/postgres/migrador';
import { criarPool, type Pool } from '../../../src/infra/postgres/pool';
import { ConsultarMetricas } from '../../../src/modules/identity/application/consultar-metricas';
import type { Metricas } from '../../../src/modules/identity/domain/metricas';
import { SQL_CADASTROS_E_ATIVACAO } from '../../../src/modules/identity/infra/metricas-consulta-postgres';
import type { Result } from '../../../src/shared-kernel';
import { montarCobranca, restaurarCobranca } from '../../support/billing';
import { casoDeUso, ctxDe, montarDepsDeTeste } from '../../support/identity';
import { consultar, executar, inserir, obterBancoDeTeste } from '../../support/postgres';
import { relogioAjustavel } from '../../support/relogio';
import { criarAppDeTeste, criarUsuarioDeTeste, emitirAccessToken } from '../../support/usuarios';

const MIGRACOES = join(import.meta.dir, '../../../../../db/migrations');
const AGORA = '2027-03-15T12:00:00Z';

const valor = <T>(r: Result<T>): T => {
  if (!r.ok) throw new Error(`falha inesperada: ${r.erro.code}`);
  return r.valor;
};

/** As métricas olham o banco todo: cada cenário usa um banco só dele. */
async function bancoProprio(): Promise<{ pool: Pool; descartar(): Promise<void> }> {
  const { url, pool: principal } = await obterBancoDeTeste();
  const nome = `metricas_${crypto.randomUUID().slice(0, 8)}`;
  await principal.query(`CREATE DATABASE ${nome}`);
  const pool = criarPool(url.replace(/\/[^/]+$/, `/${nome}`), { max: 2 });
  await aplicarMigracoes(pool, MIGRACOES);
  return {
    pool,
    descartar: async () => {
      await pool.end();
      await principal.query(`DROP DATABASE IF EXISTS ${nome}`);
    },
  };
}

type Conta = {
  papel?: 'ADMIN' | 'USER';
  criadoEm: string;
  /** Instantes de criação dos lançamentos. */
  lancamentos?: string[];
  assinatura?: { gratisAte?: string; testeUsadoEm?: string; pagoAte?: string; canceladaEm?: string };
  cobrancas?: Cobranca[];
};
type Cobranca = {
  valor: number;
  pagoEm: string;
  status?: 'PAGA' | 'ESTORNADA' | 'CONTESTADA';
  meio?: 'PIX' | 'MANUAL';
};

async function cobrar(pool: Pool, usuarioId: number | null, c: Cobranca): Promise<void> {
  await executar(
    pool,
    `INSERT INTO cobranca (referencia, usuario_id, plano_id, valor, meio, status, pago_em)
     SELECT gen_random_uuid(), :u::integer, id, :v, :m, :s, :p FROM plano WHERE codigo = 'PESSOAL'`,
    { u: usuarioId, v: c.valor, m: c.meio ?? 'PIX', s: c.status ?? 'PAGA', p: c.pagoEm },
  );
}

async function criarConta(pool: Pool, nome: string, c: Conta): Promise<number> {
  const id = await inserir(
    pool,
    `INSERT INTO usuario (email, nome, senha_hash, papel, criado_em) VALUES (:e, :n, 'h', :p, :c)`,
    { e: `${nome}@segredo.dev`, n: `Pessoa ${nome}`, p: c.papel ?? 'USER', c: c.criadoEm },
  );
  const responsavel = await inserir(pool, `INSERT INTO responsavel (usuario_id, nome) VALUES (:u, 'Eu')`, {
    u: id,
  });
  for (const em of c.lancamentos ?? []) {
    await executar(
      pool,
      `INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, estabelecimento,
         estabelecimento_normalizado, valor, responsavel_id, criado_em)
       VALUES (:u, 'APORTE_RESERVA', '2027-01-01', '2027-01-01', 'Reserva', 'reserva', 777.77, :r, :em)`,
      { u: id, r: responsavel, em },
    );
  }
  if (c.assinatura) {
    const a = c.assinatura;
    await executar(
      pool,
      `INSERT INTO assinatura (usuario_id, plano_id, origem, gratis_ate, teste_usado_em, pago_ate, renovacao_cancelada_em)
       SELECT :u, id, :o, :g::timestamptz, :t::timestamptz, :p::timestamptz, :r::timestamptz
         FROM plano WHERE codigo = 'PESSOAL'`,
      {
        u: id,
        o: a.pagoAte ? 'PAGA' : 'TESTE',
        g: a.gratisAte ?? null,
        t: a.testeUsadoEm ?? null,
        p: a.pagoAte ?? null,
        r: a.canceladaEm ?? null,
      },
    );
  }
  for (const cob of c.cobrancas ?? []) await cobrar(pool, id, cob);
  return id;
}

const vezes = (n: number, em: string) => Array.from({ length: n }, () => em);
const ANTIGA = '2026-11-01T12:00:00Z';

describe('T2-O8 métricas do negócio (D3, RN-MET)', () => {
  let pool: Pool;
  let descartar: () => Promise<void>;
  let metricas: Metricas;

  beforeAll(async () => {
    ({ pool, descartar } = await bancoProprio());
    // 23h30 de 31/01 em Campo Grande: janeiro, embora em UTC já seja fevereiro. 4 lançamentos: não ativou.
    await criarConta(pool, 'virada', {
      criadoEm: '2027-02-01T03:30:00Z',
      lancamentos: vezes(4, '2027-02-03T12:00:00Z'),
    });
    await criarConta(pool, 'ativada', {
      criadoEm: '2027-01-10T12:00:00Z',
      lancamentos: vezes(5, '2027-01-16T12:00:00Z'),
    });
    await criarConta(pool, 'oitavo-dia', {
      criadoEm: '2027-02-05T12:00:00Z',
      lancamentos: [...vezes(4, '2027-02-06T12:00:00Z'), '2027-02-12T12:00:01Z'],
    });
    await criarConta(pool, 'recente', {
      criadoEm: '2027-03-12T12:00:00Z',
      lancamentos: vezes(5, '2027-03-13T12:00:00Z'),
    });
    // Teste terminado em janeiro e pago no 6º dia: converteu. O mês pago venceu em fevereiro, sem renovar.
    await criarConta(pool, 'converteu', {
      criadoEm: ANTIGA,
      assinatura: {
        testeUsadoEm: '2027-01-06T12:00:00Z',
        gratisAte: '2027-01-20T12:00:00Z',
        pagoAte: '2027-02-26T12:00:00Z',
      },
      cobrancas: [{ valor: 19.9, pagoEm: '2027-01-26T12:00:00Z' }],
    });
    // Pagou no 8º dia depois do teste: não conta como conversão, mas é pagante.
    await criarConta(pool, 'tarde', {
      criadoEm: ANTIGA,
      assinatura: {
        testeUsadoEm: '2027-01-27T12:00:00Z',
        gratisAte: '2027-02-10T12:00:00Z',
        pagoAte: '2027-03-18T12:00:00Z',
      },
      cobrancas: [{ valor: 19.9, pagoEm: '2027-02-18T12:00:00Z' }],
    });
    await criarConta(pool, 'estornada', {
      criadoEm: ANTIGA,
      assinatura: { testeUsadoEm: '2027-02-06T12:00:00Z', gratisAte: '2027-02-20T12:00:00Z' },
      cobrancas: [{ valor: 19.9, pagoEm: '2027-02-21T12:00:00Z', status: 'ESTORNADA' }],
    });
    // Cancelou a renovação e ainda usa o que pagou: pagante e cancelamento, fora da receita recorrente.
    await criarConta(pool, 'cancelou', {
      criadoEm: ANTIGA,
      assinatura: { pagoAte: '2027-03-25T12:00:00Z', canceladaEm: '2027-03-05T12:00:00Z' },
      cobrancas: [{ valor: 29.9, pagoEm: '2027-02-25T12:00:00Z' }],
    });
    // Pagamento registrado à mão entra como os outros; a receita recorrente usa o último valor pago.
    await criarConta(pool, 'manual', {
      criadoEm: ANTIGA,
      assinatura: { pagoAte: '2027-04-10T12:00:00Z' },
      cobrancas: [
        { valor: 19.9, pagoEm: '2027-02-10T12:00:00Z' },
        { valor: 10.01, pagoEm: '2027-03-10T12:00:00Z', meio: 'MANUAL' },
        { valor: 50, pagoEm: '2027-03-11T12:00:00Z', status: 'CONTESTADA' },
      ],
    });
    // Venceu, voltou a pagar no mesmo mês e está em dia: não é cancelamento.
    await criarConta(pool, 'voltou', {
      criadoEm: ANTIGA,
      assinatura: { pagoAte: '2027-04-12T12:00:00Z' },
      cobrancas: [
        { valor: 19.9, pagoEm: '2027-02-01T12:00:00Z' },
        { valor: 19.9, pagoEm: '2027-03-12T12:00:00Z' },
      ],
    });
    // Conta excluída: a cobrança fica, sem dono (23h30 de 31/01 em Campo Grande).
    await cobrar(pool, null, { valor: 19.9, pagoEm: '2027-02-01T03:30:00Z' });
    const admin = await criarConta(pool, 'admin', {
      papel: 'ADMIN',
      criadoEm: '2027-02-02T12:00:00Z',
      lancamentos: vezes(5, '2027-02-03T12:00:00Z'),
      assinatura: {
        testeUsadoEm: '2027-02-02T12:00:00Z',
        gratisAte: '2027-02-16T12:00:00Z',
        pagoAte: '2027-04-01T12:00:00Z',
        canceladaEm: '2027-03-02T12:00:00Z',
      },
      cobrancas: [{ valor: 100, pagoEm: '2027-02-17T12:00:00Z' }],
    });
    const deps = montarDepsDeTeste(pool, relogioAjustavel(AGORA));
    metricas = valor(
      await casoDeUso(ConsultarMetricas, pool, deps).rodar(
        { meses: 3 },
        ctxDe({ id: admin, papel: 'ADMIN' }),
      ),
    );
  });
  afterAll(() => descartar());

  test('T2-O8 CA-M01: cada número bate com a definição, inclusive às 23h30 do último dia do mês', () => {
    expect(metricas).toEqual({
      geradoEm: new Date(AGORA),
      pagantesHoje: 4,
      receitaRecorrenteCentavos: 4981,
      meses: [
        {
          mes: '2027-01',
          parcial: false,
          cadastros: 2,
          ativacao: { total: 1, de: 2, emObservacao: 0 },
          conversaoDoTeste: { total: 1, de: 1, emObservacao: 0 },
          cancelamentos: 0,
          recebidoCentavos: 3980,
        },
        {
          mes: '2027-02',
          parcial: false,
          cadastros: 1,
          ativacao: { total: 0, de: 1, emObservacao: 0 },
          conversaoDoTeste: { total: 0, de: 2, emObservacao: 0 },
          cancelamentos: 1,
          recebidoCentavos: 8960,
        },
        {
          mes: '2027-03',
          parcial: true,
          cadastros: 1,
          ativacao: { total: 0, de: 0, emObservacao: 1 },
          conversaoDoTeste: { total: 0, de: 0, emObservacao: 0 },
          cancelamentos: 1,
          recebidoCentavos: 2991,
        },
      ],
    });
  });

  test('T2-O8 CA-M02: mês sem cadastro nem teste vem com denominador zero', async () => {
    const deps = montarDepsDeTeste(pool, relogioAjustavel('2026-09-10T12:00:00Z'));
    const m = valor(
      await casoDeUso(ConsultarMetricas, pool, deps).rodar({ meses: 1 }, ctxDe({ id: 1, papel: 'ADMIN' })),
    );
    expect(m.meses).toEqual([
      {
        mes: '2026-09',
        parcial: true,
        cadastros: 0,
        ativacao: { total: 0, de: 0, emObservacao: 0 },
        conversaoDoTeste: { total: 0, de: 0, emObservacao: 0 },
        cancelamentos: 0,
        recebidoCentavos: 0,
      },
    ]);
  });

  test('T2-O8 CA-M03: conta com menos de 7 dias fica em observação; ao completar 7 dias entra na conta', async () => {
    const em = async (agora: string) => {
      const deps = montarDepsDeTeste(pool, relogioAjustavel(agora));
      const caso = casoDeUso(ConsultarMetricas, pool, deps);
      return valor(await caso.rodar({ meses: 1 }, ctxDe({ id: 1, papel: 'ADMIN' }))).meses[0]?.ativacao;
    };
    expect(await em('2027-03-19T11:59:59Z')).toEqual({ total: 0, de: 0, emObservacao: 1 });
    expect(await em('2027-03-19T12:00:00Z')).toEqual({ total: 1, de: 1, emObservacao: 0 });
  });

  test('T2-O8 CA-M03: teste terminado há menos de 7 dias ainda pode converter: em observação, fora da conta', async () => {
    const em = async (agora: string) => {
      const caso = casoDeUso(ConsultarMetricas, pool, montarDepsDeTeste(pool, relogioAjustavel(agora)));
      return valor(await caso.rodar({ meses: 1 }, ctxDe({ id: 1, papel: 'ADMIN' }))).meses[0]
        ?.conversaoDoTeste;
    };
    // `converteu`: o teste terminou em 20/01 às 12h; o pagamento é do dia 26.
    expect(await em('2027-01-27T11:59:59Z')).toEqual({ total: 0, de: 0, emObservacao: 1 });
    expect(await em('2027-01-27T12:00:00Z')).toEqual({ total: 1, de: 1, emObservacao: 0 });
  });

  test('T2-O8 CA-M04: estorno, contestação, renovação cancelada e conta excluída, em centavos exatos', async () => {
    // Fevereiro: 19,90 (tarde) + 29,90 (cancelou) + 19,90 (manual) + 19,90 (voltou), sem o estorno nem o do admin.
    expect(metricas.meses[1]?.recebidoCentavos).toBe(1990 + 2990 + 1990 + 1990);
    // Março: 10,01 (manual) + 19,90 (voltou), sem os 50,00 contestados.
    expect(metricas.meses[2]?.recebidoCentavos).toBe(1001 + 1990);
    // Janeiro: 19,90 (converteu) + 19,90 da conta excluída.
    expect(metricas.meses[0]?.recebidoCentavos).toBe(1990 + 1990);
    // Recorrente: tarde + manual (último valor) + voltou; quem cancelou a renovação fica fora.
    expect(metricas.receitaRecorrenteCentavos).toBe(1990 + 1001 + 1990);
  });

  test('T2-O8 CA-M05: a resposta não traz nome, e-mail, id nem valor financeiro de pessoa', () => {
    const texto = JSON.stringify(metricas);
    expect(texto).not.toMatch(/segredo\.dev|Pessoa|77777|777\.77/);
    const chaves = new Set<string>();
    JSON.parse(texto, (k, v) => {
      if (k !== '' && !/^\d+$/.test(k)) chaves.add(k);
      return v;
    });
    expect([...chaves].sort()).toEqual([
      'ativacao',
      'cadastros',
      'cancelamentos',
      'conversaoDoTeste',
      'de',
      'emObservacao',
      'geradoEm',
      'mes',
      'meses',
      'pagantesHoje',
      'parcial',
      'recebidoCentavos',
      'receitaRecorrenteCentavos',
      'total',
    ]);
  });

  test('T2-O8 D3: com 50 mil lançamentos a ativação usa o índice por usuário e criação', async () => {
    const u = await criarConta(pool, 'volume', { criadoEm: '2025-01-01T12:00:00Z' });
    await executar(
      pool,
      `INSERT INTO lancamento (usuario_id, tipo, data_lancamento, competencia, estabelecimento,
         estabelecimento_normalizado, valor, responsavel_id, criado_em)
       SELECT :u, 'APORTE_RESERVA', '2025-02-01', '2025-02-01', 'Reserva', 'reserva', 1,
              (SELECT id FROM responsavel WHERE usuario_id = :u), timestamptz '2025-02-01' + n * interval '1 minute'
         FROM generate_series(1, 50000) n`,
      { u },
    );
    await pool.query('ANALYZE lancamento');
    const plano = await pool.query<{ 'QUERY PLAN': string }>(`EXPLAIN ${SQL_CADASTROS_E_ATIVACAO}`, [
      new Date(AGORA),
      24,
    ]);
    const texto = plano.rows.map((l) => l['QUERY PLAN']).join('\n');
    expect(texto).toContain('ix_lanc_usuario_criado');
    expect(texto).not.toContain('Seq Scan on lancamento');
  });
});

describe('T2-O8 GET /admin/metricas', () => {
  const pedir = async (papel: 'ADMIN' | 'USER' | null, query = '') => {
    const { pool } = await obterBancoDeTeste();
    const app = await criarAppDeTeste();
    const token = papel && (await emitirAccessToken(await criarUsuarioDeTeste(pool, { papel })));
    return app.request(`/api/v1/admin/metricas${query}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  };

  test('T2-O8 CA-M01: o administrador recebe 6 meses por padrão, o último parcial', async () => {
    const res = await pedir('ADMIN');
    expect(res.status).toBe(200);
    const dto = (await res.json()) as MetricasDto;
    expect(dto.meses).toHaveLength(6);
    expect(dto.meses.map((m) => m.parcial)).toEqual([false, false, false, false, false, true]);
    expect(Number.isNaN(Date.parse(dto.geradoEm))).toBe(false);
  });

  test('T2-O8 CA-M06: usuário comum recebe 403 e quem não tem sessão, 401', async () => {
    const proibido = await pedir('USER');
    expect(proibido.status).toBe(403);
    expect(((await proibido.json()) as { code: string }).code).toBe('ACESSO_NEGADO');
    expect((await pedir(null)).status).toBe(401);
  });

  test('T2-O8 CA-M07: meses fora de 1 a 24, ou texto, responde 422', async () => {
    for (const meses of ['0', '25', 'seis', '1.5']) {
      const res = await pedir('ADMIN', `?meses=${meses}`);
      expect(res.status, meses).toBe(422);
      expect(((await res.json()) as { code: string }).code).toBe('ENTRADA_INVALIDA');
    }
    for (const meses of ['1', '24']) expect((await pedir('ADMIN', `?meses=${meses}`)).status).toBe(200);
  });
});

describe('T2-O8 CA-M04: cancelar e voltar a pagar, pelo app', () => {
  test('T2-O8 CA-M04: quem cancelou conta no mês; se voltar a pagar, deixa de contar', async () => {
    const m = await montarCobranca();
    try {
      const u = await m.pessoa();
      const marco = async () => {
        const r = await m.como(m.admin, 'GET', '/admin/metricas?meses=1');
        const dto = r.corpo as unknown as MetricasDto;
        return { cancelamentos: dto.meses[0]?.cancelamentos ?? -1, pagantes: dto.pagantesHoje };
      };
      const antes = await marco();
      expect((await m.pagar(u)).status).toBe(201);
      expect(await marco()).toEqual({ cancelamentos: antes.cancelamentos, pagantes: antes.pagantes + 1 });

      m.relogio.avancar(60_000);
      expect((await m.como(u, 'POST', '/eu/assinatura/cancelar')).status).toBe(204);
      expect(await marco()).toEqual({
        cancelamentos: antes.cancelamentos + 1,
        pagantes: antes.pagantes + 1,
      });

      m.relogio.avancar(60_000);
      expect((await m.pagar(u)).status).toBe(201);
      expect(await marco()).toEqual({ cancelamentos: antes.cancelamentos, pagantes: antes.pagantes + 1 });
      const [linha] = await consultar<{ N: number }>(
        m.pool,
        'SELECT count(*) AS n FROM cobranca WHERE usuario_id = :u',
        { u: u.id },
      );
      expect(linha?.N).toBe(2);
    } finally {
      await restaurarCobranca(m.pool);
    }
  });
});
