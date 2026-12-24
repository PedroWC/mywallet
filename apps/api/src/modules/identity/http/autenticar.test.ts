import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import pino from 'pino';
import { criarApp } from '../../../infra/http/app';
import { criarLogger } from '../../../infra/logger';
import { relogioFixo } from '../../../shared-kernel';
import type { EmissorDeAccessToken } from '../domain/portas';
import type { TokenApi } from '../domain/token-api';
import type { Papel, StatusUsuario } from '../domain/usuario';
import { autenticar } from './autenticar';
import { autenticarToken } from './autenticar-token';
import { exigirPermissaoDaRota } from './permissao-da-rota';

const jwt: EmissorDeAccessToken = {
  emitir: async () => ({ token: 'x', expiraEm: new Date(0) }),
  verificar: async (token) =>
    token === 'valido-7' ? { usuarioId: 7, papel: 'ADMIN', jti: 'j', emitidoEm: new Date(0) } : null,
};

function app(acesso: { status: StatusUsuario; papel: Papel } | null) {
  const consultas: number[] = [];
  const a = criarApp({
    logger: pino({ level: 'silent' }),
    prontidao: async () => true,
    relogio: relogioFixo('2026-12-07T12:00:00Z'),
    montarRotasV1: (v1) => {
      const mw = autenticar({
        jwt,
        consultarAcesso: async (id) => {
          consultas.push(id);
          return acesso;
        },
      });
      v1.get('/p', mw, (c) => c.json(c.get('contexto')));
      v1.use('/admin/*', mw, exigirPermissaoDaRota);
      v1.get('/admin/usuarios', (c) => c.json({}));
      v1.get('/admin/rota-nova', (c) => c.json({}));
    },
  });
  return { a, consultas };
}

const pedir = (a: ReturnType<typeof app>['a'], auth?: string) =>
  a.request('/api/v1/p', {
    headers: { 'X-Real-IP': '198.51.100.9', ...(auth ? { Authorization: auth } : {}) },
  });

describe('autenticar', () => {
  test('T2-O1 CA-01: access token emitido antes de tokens_validos_apos é recusado; depois, aceito (M-07)', async () => {
    const emissor: EmissorDeAccessToken = {
      emitir: jwt.emitir,
      verificar: async () => ({
        usuarioId: 7,
        papel: 'USER',
        jti: 'j',
        emitidoEm: new Date('2026-12-07T12:00:00Z'),
      }),
    };
    const montar = (corte: Date | null) =>
      criarApp({
        logger: pino({ level: 'silent' }),
        prontidao: async () => true,
        relogio: relogioFixo('2026-12-07T12:00:00Z'),
        montarRotasV1: (v1) => {
          v1.get(
            '/p',
            autenticar({
              jwt: emissor,
              consultarAcesso: async () => ({ status: 'ATIVO', papel: 'USER', tokensValidosApos: corte }),
            }),
            (c) => c.json({}),
          );
        },
      });
    const pedirCom = (a: ReturnType<typeof montar>) =>
      a.request('/api/v1/p', { headers: { Authorization: 'Bearer t', 'X-Real-IP': '198.51.100.9' } });
    expect((await pedirCom(montar(new Date('2026-12-07T12:00:01Z')))).status).toBe(401);
    // mesmo segundo do corte: vale (iat tem resolução de segundos)
    expect((await pedirCom(montar(new Date('2026-12-07T12:00:00.500Z')))).status).toBe(200);
    expect((await pedirCom(montar(null))).status).toBe(200);
  });
  test('CA-07: token de API (ext_) é recusado de forma explícita, sem consultar o JWT nem o banco', async () => {
    const verificados: string[] = [];
    const emissor: EmissorDeAccessToken = {
      emitir: jwt.emitir,
      // Um emissor que aceitasse qualquer texto abriria a brecha: a recusa não pode depender dele.
      verificar: async (t) => {
        verificados.push(t);
        return { usuarioId: 7, papel: 'ADMIN', jti: 'j', emitidoEm: new Date(0) };
      },
    };
    const consultas: number[] = [];
    const a = criarApp({
      logger: pino({ level: 'silent' }),
      prontidao: async () => true,
      relogio: relogioFixo('2026-12-07T12:00:00Z'),
      montarRotasV1: (v1) => {
        const mw = autenticar({
          jwt: emissor,
          consultarAcesso: async (id) => {
            consultas.push(id);
            return { status: 'ATIVO', papel: 'USER' };
          },
        });
        v1.get('/p', mw, (c) => c.json(c.get('contexto')));
      },
    });
    const res = await pedir(a, `Bearer ext_${'a'.repeat(43)}`);
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('SESSAO_INVALIDA');
    expect(verificados).toEqual([]);
    expect(consultas).toEqual([]);
  });

  test('sem Bearer → 401 NAO_AUTENTICADO', async () => {
    const res = await pedir(app({ status: 'ATIVO', papel: 'USER' }).a);
    expect(res.status).toBe(401);
    expect(res.headers.get('content-type')).toStartWith('application/problem+json');
    const corpo = await res.json();
    expect(corpo.code).toBe('NAO_AUTENTICADO');
    expect(corpo.detail).toBe('Faça login para continuar.');
  });

  test('token inválido → 401 SESSAO_INVALIDA', async () => {
    const res = await pedir(app({ status: 'ATIVO', papel: 'USER' }).a, 'Bearer outro');
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('SESSAO_INVALIDA');
  });

  test('usuário inexistente → 401 SESSAO_INVALIDA', async () => {
    const res = await pedir(app(null).a, 'Bearer valido-7');
    expect((await res.json()).code).toBe('SESSAO_INVALIDA');
  });

  test('RN-USR-06: usuário BLOQUEADO com token válido → 401 SESSAO_INVALIDA', async () => {
    const res = await pedir(app({ status: 'BLOQUEADO', papel: 'ADMIN' }).a, 'Bearer valido-7');
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('SESSAO_INVALIDA');
  });

  test('papel do banco prevalece sobre o do token e o contexto leva request id e IP', async () => {
    const { a, consultas } = app({ status: 'ATIVO', papel: 'USER' });
    const res = await a.request('/api/v1/p', {
      headers: {
        Authorization: 'Bearer valido-7',
        'X-Real-IP': '198.51.100.9',
        'X-Request-Id': 'req-12345678',
      },
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      usuarioId: 7,
      papel: 'USER',
      requestId: 'req-12345678',
      ip: '198.51.100.9',
    });
    expect(consultas).toEqual([7]);
  });
});

describe('T2-O8 exigirPermissaoDaRota (RN-PAP-01)', () => {
  const status = async (papel: Papel, caminho: string) => {
    const res = await app({ status: 'ATIVO', papel }).a.request(`/api/v1${caminho}`, {
      headers: { Authorization: 'Bearer valido-7' },
    });
    return [res.status, ((await res.json()) as { code?: string }).code];
  };

  test('T2-O8 CA-P01: rota declarada abre para o papel com a permissão e fecha para o USER', async () => {
    expect(await status('SUPORTE', '/admin/usuarios')).toEqual([200, undefined]);
    expect(await status('USER', '/admin/usuarios')).toEqual([403, 'ACESSO_NEGADO']);
  });

  test('T2-O8 CA-P01: rota administrativa não declarada, ou inexistente, exige SISTEMA', async () => {
    expect(await status('ADMIN', '/admin/rota-nova')).toEqual([200, undefined]);
    for (const papel of ['SUPORTE', 'FINANCEIRO', 'USER'] as const) {
      expect(await status(papel, '/admin/rota-nova')).toEqual([403, 'ACESSO_NEGADO']);
      expect(await status(papel, '/admin/nao-existe')).toEqual([403, 'ACESSO_NEGADO']);
    }
  });
});

describe('usuario_id nos logs de requisição (O-01)', () => {
  const TOKEN_API = 'ext_segredo-de-teste-123456789';
  const tokenApi: TokenApi = {
    id: 3,
    usuarioId: 7,
    nome: 'agente',
    prefixo: 'ext_segre',
    tokenHash: 'h',
    escopos: ['lancamentos:criar'],
    expiraEm: new Date('2027-01-01T00:00:00Z'),
    revogadoEm: null,
    ultimoUsoEm: null,
    criadoEm: new Date('2026-12-01T00:00:00Z'),
  };

  function appComLog() {
    const linhas: string[] = [];
    const logger = criarLogger('info', { write: (s: string) => void linhas.push(s) });
    const acesso = { status: 'ATIVO' as StatusUsuario, papel: 'USER' as Papel };
    const a = criarApp({
      logger,
      prontidao: async () => true,
      relogio: relogioFixo('2026-12-07T12:00:00Z'),
      montarRotasV1: (v1) => {
        v1.get('/p', autenticar({ jwt, consultarAcesso: async () => acesso }), (c) => c.json({}));
        v1.get(
          '/agente',
          autenticarToken(
            {
              tokens: { hash: (t: string) => `h:${t}` },
              relogio: relogioFixo('2026-12-07T12:00:00Z'),
              buscarToken: async () => tokenApi,
              consultarAcesso: async () => acesso,
              tokenApiLiberado: async () => true,
              registrarUso: async () => {},
            },
            'lancamentos:criar',
          ),
          (c) => c.json({}),
        );
      },
    });
    const acessos = () =>
      linhas.map((l) => JSON.parse(l) as Record<string, unknown>).filter((r) => r.msg === 'requisicao');
    return { a, linhas, acessos };
  }

  test('CA-23: requisição autenticada loga usuario_id numérico e o mesmo request_id da resposta', async () => {
    const { a, acessos } = appComLog();
    const res = await a.request('/api/v1/p', { headers: { Authorization: 'Bearer valido-7' } });
    expect(res.status).toBe(200);
    const [acesso] = acessos();
    expect(acesso?.usuario_id).toBe(7);
    expect(acesso?.request_id).toBe(res.headers.get('x-request-id'));
  });

  test('CA-24: anônima e com autenticação recusada não têm o campo usuario_id', async () => {
    const { a, acessos } = appComLog();
    await a.request('/health');
    await a.request('/api/v1/p', { headers: { Authorization: 'Bearer invalido' } });
    const registros = acessos();
    expect(registros).toHaveLength(2);
    for (const r of registros) expect('usuario_id' in r).toBe(false);
  });

  test('CA-25: requisição com token de API também loga usuario_id', async () => {
    const { a, acessos } = appComLog();
    const res = await a.request('/api/v1/agente', { headers: { Authorization: `Bearer ${TOKEN_API}` } });
    expect(res.status).toBe(200);
    expect(acessos()[0]?.usuario_id).toBe(7);
  });

  test('CA-26: nenhuma linha de log carrega e-mail nem nome do usuário', async () => {
    const { a, linhas } = appComLog();
    await a.request('/api/v1/p', { headers: { Authorization: 'Bearer valido-7' } });
    const saida = linhas.join('');
    expect(saida).not.toContain('@');
    expect(saida).not.toContain('agente');
  });

  test('middleware montado sem o logger do criarApp não quebra a requisição autenticada', async () => {
    const solto = new Hono();
    solto.get(
      '/p',
      autenticar({ jwt, consultarAcesso: async () => ({ status: 'ATIVO', papel: 'USER' }) }),
      (c) => c.json({ ok: true }),
    );
    const res = await solto.request('/p', { headers: { Authorization: 'Bearer valido-7' } });
    expect(res.status).toBe(200);
  });
});
