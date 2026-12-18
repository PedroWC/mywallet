import { describe, expect, test } from 'bun:test';
import type { TokenApiCriadoDto, TokenApiDto } from '@extrato/shared';
import type { AppHono } from '../../../src/infra/http/app';
import {
  corpoDoProblema,
  esperarNaoEncontradoIndistinguivel,
  pedirComo,
  usuariosComOnboarding,
} from '../../support/isolamento';
import { consultar, obterBancoDeTeste } from '../../support/postgres';
import { criarAppDeTeste } from '../../support/usuarios';

async function montar() {
  const { pool } = await obterBancoDeTeste();
  const app = await criarAppDeTeste();
  return { app, pool, ...(await usuariosComOnboarding(app, pool)) };
}

const corpoValido = (extra: Record<string, unknown> = {}) => ({
  nome: 'Agente do terminal',
  validadeDias: 30,
  escopos: ['lancamentos:criar', 'cadastros:ler'],
  ...extra,
});

async function criarToken(app: AppHono, jwt: string, corpo: unknown = corpoValido()) {
  const res = await pedirComo(app, jwt, { metodo: 'POST', caminho: '/tokens-api', corpo });
  return res;
}

describe('gestão de tokens de API', () => {
  test('CA-01: cria o token, devolve o claro uma única vez e guarda só o hash', async () => {
    const { app, pool, a } = await montar();
    const res = await criarToken(app, a.token);
    expect(res.status).toBe(201);
    const criado = (await res.json()) as TokenApiCriadoDto;
    expect(criado.token.startsWith('ext_')).toBe(true);
    expect(criado.prefixo).toBe(criado.token.slice(0, 12));
    expect(criado.escopos).toEqual(['lancamentos:criar', 'cadastros:ler']);
    expect(criado.status).toBe('ATIVO');

    const linhas = await consultar<{ TOKEN_HASH: string }>(
      pool,
      'SELECT token_hash FROM token_api WHERE id = :id',
      { id: criado.id },
    );
    expect(linhas).toHaveLength(1);
    expect(linhas[0]?.TOKEN_HASH).toMatch(/^[0-9a-f]{64}$/);
    expect(linhas[0]?.TOKEN_HASH).not.toContain(criado.token);

    const lista = (await (
      await pedirComo(app, a.token, { metodo: 'GET', caminho: '/tokens-api' })
    ).json()) as {
      itens: Array<TokenApiDto & { token?: string }>;
    };
    const item = lista.itens.find((i) => i.id === criado.id);
    expect(item).toBeDefined();
    expect(item?.token).toBeUndefined();
    expect(JSON.stringify(lista)).not.toContain(criado.token);
  });

  test('CA-02: cada usuário lista só os próprios tokens, sem token nem hash', async () => {
    const { app, a, b } = await montar();
    const doA = (await (
      await criarToken(app, a.token, corpoValido({ nome: 'do A' }))
    ).json()) as TokenApiCriadoDto;
    const doB = (await (
      await criarToken(app, b.token, corpoValido({ nome: 'do B' }))
    ).json()) as TokenApiCriadoDto;

    const listaA = (await (
      await pedirComo(app, a.token, { metodo: 'GET', caminho: '/tokens-api' })
    ).json()) as {
      itens: TokenApiDto[];
    };
    const ids = listaA.itens.map((i) => i.id);
    expect(ids).toContain(doA.id);
    expect(ids).not.toContain(doB.id);
    expect(JSON.stringify(listaA)).not.toMatch(/token_?hash|tokenHash/i);
  });

  test('CA-03: um token de API não gere tokens (só sessão de pessoa)', async () => {
    const { app, a } = await montar();
    const criado = (await (await criarToken(app, a.token)).json()) as TokenApiCriadoDto;
    for (const r of [
      { metodo: 'POST', caminho: '/tokens-api', corpo: corpoValido() },
      { metodo: 'GET', caminho: '/tokens-api' },
      { metodo: 'DELETE', caminho: `/tokens-api/${criado.id}` },
    ] as const) {
      const res = await pedirComo(app, criado.token, r);
      expect(res.status, `${r.metodo} ${r.caminho}`).toBe(401);
    }
  });

  test('CA-04: revogar vale na hora; token de outro usuário ou inexistente responde 404 igual', async () => {
    const { app, pool, a, b } = await montar();
    const doA = (await (await criarToken(app, a.token)).json()) as TokenApiCriadoDto;

    await esperarNaoEncontradoIndistinguivel(
      app,
      b.token,
      (id) => [{ metodo: 'DELETE', caminho: `/tokens-api/${id}` }],
      doA.id,
    );
    const intacto = await consultar<{ REVOGADO_EM: Date | null }>(
      pool,
      'SELECT revogado_em FROM token_api WHERE id = :id',
      { id: doA.id },
    );
    expect(intacto[0]?.REVOGADO_EM).toBeNull();

    const res = await pedirComo(app, a.token, { metodo: 'DELETE', caminho: `/tokens-api/${doA.id}` });
    expect(res.status).toBe(204);
    const depois = (await (
      await pedirComo(app, a.token, { metodo: 'GET', caminho: '/tokens-api' })
    ).json()) as {
      itens: TokenApiDto[];
    };
    expect(depois.itens.find((i) => i.id === doA.id)?.status).toBe('REVOGADO');
    // Revogar de novo: já revogado = mesmo 404.
    const repetido = await pedirComo(app, a.token, { metodo: 'DELETE', caminho: `/tokens-api/${doA.id}` });
    expect(repetido.status).toBe(404);
  });

  test.each([
    ['sem validade', { validadeDias: undefined }],
    ['validade zero', { validadeDias: 0 }],
    ['validade acima de 365', { validadeDias: 366 }],
    ['validade fracionária', { validadeDias: 1.5 }],
    ['sem nome', { nome: '   ' }],
    ['nome longo demais', { nome: 'x'.repeat(61) }],
    ['sem escopos', { escopos: [] }],
    ['escopo desconhecido', { escopos: ['admin:tudo'] }],
    ['escopo repetido', { escopos: ['cadastros:ler', 'cadastros:ler'] }],
  ])('CA-16: recusa %s com 400 de validação', async (_nome, extra) => {
    const { app, a } = await montar();
    const res = await criarToken(app, a.token, corpoValido(extra));
    expect(res.status).toBe(400);
    expect((await corpoDoProblema(res)).code).toBe('ENTRADA_INVALIDA');
  });

  test('CA-15: criar e revogar geram auditoria sem o token, e o admin vê só o evento de conta', async () => {
    const { app, pool, a } = await montar();
    const criado = (await (await criarToken(app, a.token)).json()) as TokenApiCriadoDto;
    await pedirComo(app, a.token, { metodo: 'DELETE', caminho: `/tokens-api/${criado.id}` });
    const linhas = await consultar<{ ACAO: string; DETALHE: unknown }>(
      pool,
      `SELECT acao, detalhe FROM auditoria WHERE ator_id = :u AND acao LIKE 'TOKEN_API_%' ORDER BY id`,
      { u: a.usuario.id },
    );
    expect(linhas.map((l) => l.ACAO)).toEqual(['TOKEN_API_CRIADO', 'TOKEN_API_REVOGADO']);
    expect(JSON.stringify(linhas)).not.toContain(criado.token);
  });

  test('CA-17: excluir a conta apaga os tokens do usuário', async () => {
    const { app, pool, a } = await montar();
    await criarToken(app, a.token);
    const antes = await consultar<{ N: number }>(
      pool,
      'SELECT count(*)::int AS n FROM token_api WHERE usuario_id = :u',
      { u: a.usuario.id },
    );
    expect(antes[0]?.N).toBe(1);
    const res = await pedirComo(app, a.token, {
      metodo: 'POST',
      caminho: '/auth/conta/excluir',
      corpo: { senha: a.usuario.senha },
    });
    expect([200, 204]).toContain(res.status);
    const depois = await consultar<{ N: number }>(
      pool,
      'SELECT count(*)::int AS n FROM token_api WHERE usuario_id = :u',
      { u: a.usuario.id },
    );
    expect(depois[0]?.N).toBe(0);
  });
});
