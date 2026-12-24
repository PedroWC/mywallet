import { describe, expect, test } from 'bun:test';
import { cobrancaDasContas, dadosDoUsuarioDosModulos } from '../../../src/composicao';
import { carregarAmbiente } from '../../../src/config/ambiente';
import { ContadorDeTaxaEmMemoria } from '../../../src/infra/contador-de-taxa-memoria';
import { criarApp } from '../../../src/infra/http/app';
import { criarLogger } from '../../../src/infra/logger';
import type { Pool } from '../../../src/infra/postgres/pool';
import { criarModuloIdentity } from '../../../src/modules/identity/composicao';
import { OnboardingPostgres } from '../../../src/modules/registry/infra/onboarding-postgres';
import { criarModuloTelemetria } from '../../../src/modules/telemetria/composicao';
import { guardaDeTeste } from '../../support/guarda';
import { MailFalso, SEGREDO_JWT_TESTE } from '../../support/identity';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';
import { relogioAjustavel } from '../../support/relogio';

const ambiente = carregarAmbiente({
  DATABASE_URL: 'postgres://u:s@localhost/nao-usado',
  JWT_SECRET: SEGREDO_JWT_TESTE,
  APP_URL: 'http://app.teste',
  NODE_ENV: 'test',
  LIMITE_LOGIN_TESTE: '2',
});

let ultimoIp = 0;
const novoIp = () => `203.0.113.${++ultimoIp}`;
const novoId = () => crypto.randomUUID();

async function montar(opcoes: { pool?: Pool } = {}) {
  const { pool } = await obterBancoDeTeste();
  const relogio = relogioAjustavel('2026-12-18T12:00:00Z');
  const linhas: string[] = [];
  const logger = criarLogger('info', { write: (s: string) => void linhas.push(s) });
  const identity = criarModuloIdentity({
    pool,
    ambiente,
    relogio,
    mail: new MailFalso(),
    guarda: guardaDeTeste,
    contador: new ContadorDeTaxaEmMemoria(),
    onboarding: new OnboardingPostgres(),
    dadosDoUsuario: dadosDoUsuarioDosModulos(),
    cobranca: cobrancaDasContas(),
    logger,
  });
  const telemetria = criarModuloTelemetria({
    pool: opcoes.pool ?? pool,
    logger,
    contador: new ContadorDeTaxaEmMemoria(),
  });
  const app = criarApp({
    logger,
    prontidao: async () => true,
    relogio,
    montarRotasV1: (v1) => {
      identity.montarRotas(v1);
      telemetria.montarRotas(v1);
    },
  });
  const ip = novoIp();
  const enviar = (corpo: unknown, o: { ip?: string; bruto?: string; ua?: string } = {}) =>
    app.request('/api/v1/erros-cliente', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'X-Real-IP': o.ip ?? ip,
        'user-agent': o.ua ?? 'teste-agent/1.0',
      },
      body: o.bruto ?? JSON.stringify(corpo),
    });
  const entrarComSenhaErrada = () =>
    app.request('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'X-Real-IP': ip },
      body: JSON.stringify({ email: 'ninguem@teste.dev', senha: 'senha-errada-123' }),
    });
  return { pool, linhas, enviar, entrarComSenhaErrada, ip };
}

const valido = (extra: Record<string, unknown> = {}) => ({
  id: novoId(),
  mensagem: 'TypeError: x is undefined',
  pilha: 'at foo (app.js:1:1)',
  origem: 'excecao',
  rota: '/mes',
  versaoApp: 'abc1234',
  ...extra,
});

// O helper de teste devolve as colunas em maiúsculas.
type Linha = {
  ID: string;
  MENSAGEM: string;
  PILHA: string | null;
  ORIGEM: string;
  ROTA: string | null;
  REQUEST_ID: string | null;
  STATUS_HTTP: number | null;
  USER_AGENT: string | null;
  CRIADO_EM: Date;
};
const buscar = async (pool: Pool, id: string) =>
  (await consultar<Linha>(pool, 'SELECT * FROM erro_cliente WHERE id = :id', { id }))[0];

describe('POST /erros-cliente (M-14)', () => {
  test('CA-15: corpo válido responde 204 e grava com user_agent do cabeçalho e criado_em do servidor', async () => {
    const { pool, enviar } = await montar();
    const corpo = valido({ origem: 'api', statusHttp: 500, requestId: 'req-1' });
    const res = await enviar(corpo, { ua: 'Mozilla/5.0 (teste)' });
    expect(res.status).toBe(204);
    const linha = await buscar(pool, corpo.id);
    expect(linha?.MENSAGEM).toBe('TypeError: x is undefined');
    expect(linha?.ORIGEM).toBe('api');
    expect(linha?.STATUS_HTTP).toBe(500);
    expect(linha?.REQUEST_ID).toBe('req-1');
    expect(linha?.USER_AGENT).toBe('Mozilla/5.0 (teste)');
    expect(Math.abs((linha?.CRIADO_EM.getTime() ?? 0) - Date.now())).toBeLessThan(60_000);
  });

  test('CA-17: o mesmo id duas vezes deixa uma única linha', async () => {
    const { pool, enviar } = await montar();
    const corpo = valido();
    expect((await enviar(corpo)).status).toBe(204);
    expect((await enviar({ ...corpo, mensagem: 'outra mensagem' })).status).toBe(204);
    const linhas = await consultar<Linha>(pool, 'SELECT * FROM erro_cliente WHERE id = :id', {
      id: corpo.id,
    });
    expect(linhas).toHaveLength(1);
    expect(linhas[0]?.MENSAGEM).toBe('TypeError: x is undefined');
  });

  test('CA-16: campos longos são truncados e o reporte é aceito', async () => {
    const { pool, enviar } = await montar();
    const corpo = valido({ mensagem: 'm'.repeat(450) + 'z'.repeat(40), pilha: 'p'.repeat(3900) });
    expect((await enviar(corpo)).status).toBe(204);
    expect((await buscar(pool, corpo.id))?.PILHA).toHaveLength(3900);
  });

  test('CA-22: a rota é gravada sem query string e com ids trocados por :id', async () => {
    const { pool, enviar } = await montar();
    const corpo = valido({ rota: '/lancamentos/123?mes=2026-12' });
    expect((await enviar(corpo)).status).toBe(204);
    expect((await buscar(pool, corpo.id))?.ROTA).toBe('/lancamentos/:id');
  });

  test('byte nulo na mensagem não derruba o INSERT (22021)', async () => {
    const { pool, enviar } = await montar();
    const corpo = valido({ mensagem: 'a\u0000b' });
    expect((await enviar(corpo)).status).toBe(204);
    expect((await buscar(pool, corpo.id))?.MENSAGEM).toBe('ab');
  });

  test('CA-18: JSON inválido, id ruim e mensagem ausente respondem 204, não gravam e logam sem o conteúdo', async () => {
    const { pool, linhas, enviar } = await montar();
    const antes = (await consultar<{ N: number }>(pool, 'SELECT count(*)::int AS n FROM erro_cliente'))[0]?.N;
    const segredo = 'SEGREDO-NO-CORPO-12345';
    for (const res of [
      await enviar(null, { bruto: `{ nao e json ${segredo}` }),
      await enviar({ ...valido(), id: `nao-uuid-${segredo}` }),
      await enviar({ id: novoId(), origem: 'excecao', pilha: segredo }),
    ]) {
      expect(res.status).toBe(204);
    }
    const depois = (await consultar<{ N: number }>(pool, 'SELECT count(*)::int AS n FROM erro_cliente'))[0]
      ?.N;
    expect(depois).toBe(antes);
    const log = linhas.join('');
    expect(log).toContain('reporte de erro do cliente descartado');
    expect(log).not.toContain(segredo);
    expect(linhas.some((l) => JSON.parse(l).level === 40)).toBe(true);
  });

  test('CA-19: corpo acima de 8 KB responde 413 e não grava', async () => {
    const { pool, enviar } = await montar();
    const corpo = valido({ pilha: 'p'.repeat(9 * 1024) });
    const res = await enviar(corpo);
    expect(res.status).toBe(413);
    expect(await buscar(pool, corpo.id)).toBeUndefined();
  });

  test('CA-20: a 31ª chamada do mesmo IP responde 429 com Retry-After', async () => {
    const { enviar } = await montar();
    for (let i = 0; i < 30; i++) expect((await enviar(valido())).status).toBe(204);
    const res = await enviar(valido());
    expect(res.status).toBe(429);
    expect(Number(res.headers.get('Retry-After'))).toBeGreaterThan(0);
  });

  test('CA-20: o balde de erros não consome o de login do mesmo IP, e o inverso', async () => {
    const { enviar, entrarComSenhaErrada } = await montar();
    for (let i = 0; i < 30; i++) await enviar(valido());
    expect((await enviar(valido())).status).toBe(429);
    // O login do mesmo IP continua com a cota inteira (limite de teste: 2).
    expect((await entrarComSenhaErrada()).status).toBe(401);
    expect((await entrarComSenhaErrada()).status).toBe(401);
    expect((await entrarComSenhaErrada()).status).toBe(429);
    // E esgotar o login não impede um IP novo de reportar; no mesmo IP de login esgotado, o reporte de outro balde passa.
    const outro = await montar();
    for (let i = 0; i < 3; i++) await outro.entrarComSenhaErrada();
    expect((await outro.enviar(valido())).status).toBe(204);
  });

  test('CA-21: banco indisponível responde 503', async () => {
    const pool = {
      query: () => Promise.reject(Object.assign(new Error('banco fora'), { code: '57P01' })),
    } as unknown as Pool;
    const { enviar } = await montar({ pool });
    const res = await enviar(valido());
    expect(res.status).toBe(503);
  });

  test('é pública: não lê Authorization, não cria sessão e não grava usuário nem IP', async () => {
    const { pool, enviar } = await montar();
    const corpo = valido();
    const res = await enviar(corpo);
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toBeNull();
    const colunas = await consultar<{ COLUMN_NAME: string }>(
      pool,
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'erro_cliente'",
    );
    const nomes = colunas.map((c) => c.COLUMN_NAME);
    expect(nomes).not.toContain('usuario_id');
    expect(nomes).not.toContain('ip');
    await executar(pool, 'DELETE FROM erro_cliente WHERE id = :id', { id: corpo.id });
  });
});
