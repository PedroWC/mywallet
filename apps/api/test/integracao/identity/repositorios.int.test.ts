import { describe, expect, test } from 'bun:test';
import { ACOES_AUDITORIA } from '../../../src/application/auditoria';
import { AuditorPostgres } from '../../../src/infra/postgres/auditor-postgres';
import type { Conexao } from '../../../src/infra/postgres/conexao';
import { consultarAcesso } from '../../../src/modules/identity/infra/consultar-acesso';
import { criarRepositoriosPostgres } from '../../../src/modules/identity/infra/repositorios-postgres';
import { UsuarioRepositorioPostgres } from '../../../src/modules/identity/infra/usuario-repositorio-postgres';
import { consultar, emTransacao, obterBancoDeTeste } from '../../support/postgres';
import { criarUsuarioDeTeste } from '../../support/usuarios';

const uid = () => crypto.randomUUID().replaceAll('-', '');
const hash = () => (uid() + uid()).slice(0, 64);

async function comTx<T>(fn: (cx: Conexao) => Promise<T>): Promise<T> {
  const { pool } = await obterBancoDeTeste();
  return emTransacao(pool, fn);
}

describe('UsuarioRepositorioPostgres', () => {
  test('criar grava e-mail minúsculo e parametro_usuario; duplicado vira EMAIL_JA_CADASTRADO', async () => {
    const email = `Ana-${uid()}@Teste.dev`;
    const r = await comTx(async (cx) => {
      const repo = new UsuarioRepositorioPostgres(cx);
      const a = await repo.criar({ email, nome: 'Ana', senhaHash: 'h', papel: 'USER' });
      const b = await repo.criar({
        email: email.toLowerCase(),
        nome: 'Ana 2',
        senhaHash: 'h',
        papel: 'USER',
      });
      const param = a.ok
        ? await consultar<{ M: number }>(
            cx,
            'SELECT modo_orcamento AS m FROM parametro_usuario WHERE usuario_id = :id',
            { id: a.valor },
          )
        : null;
      return { a, b, modo: param?.[0]?.M };
    });
    expect(r.a.ok).toBe(true);
    expect(r.modo).toBe(0);
    expect(r.b.ok).toBe(false);
    if (!r.b.ok) expect(r.b.erro.code).toBe('EMAIL_JA_CADASTRADO');
    const u = await comTx((cx) => new UsuarioRepositorioPostgres(cx).buscarPorEmail(email.toLowerCase()));
    expect(u?.email).toBe(email.toLowerCase());
  });

  test('registrarFalhaLogin grava bloqueadoAte exato; registrarLoginOk zera', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    await comTx((cx) =>
      new UsuarioRepositorioPostgres(cx).registrarFalhaLogin(u.id, 0, new Date('2026-12-07T12:15:00Z')),
    );
    const a = await comTx((cx) => new UsuarioRepositorioPostgres(cx).buscarPorId(u.id));
    expect(a?.bloqueadoAte?.toISOString()).toBe('2026-12-07T12:15:00.000Z');
    await comTx((cx) =>
      new UsuarioRepositorioPostgres(cx).registrarFalhaLogin(u.id, 3, a?.bloqueadoAte ?? null),
    );
    await comTx((cx) =>
      new UsuarioRepositorioPostgres(cx).registrarLoginOk(u.id, new Date('2026-12-07T12:20:00Z')),
    );
    const b = await comTx((cx) => new UsuarioRepositorioPostgres(cx).buscarPorId(u.id));
    expect(b?.falhasLogin).toBe(0);
    expect(b?.bloqueadoAte).toBeNull();
    expect(b?.ultimoLoginEm?.toISOString()).toBe('2026-12-07T12:20:00.000Z');
  });

  test('travarAdminsAtivos devolve só admins ativos', async () => {
    const { pool } = await obterBancoDeTeste();
    const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
    const bloqueado = await criarUsuarioDeTeste(pool, { papel: 'ADMIN', status: 'BLOQUEADO' });
    const ids = await comTx((cx) => new UsuarioRepositorioPostgres(cx).travarAdminsAtivos());
    expect(ids).toContain(admin.id);
    expect(ids).not.toContain(bloqueado.id);
  });
});

describe('RefreshTokenRepositorioPostgres', () => {
  async function novoToken(usuarioId: number, familiaId: string) {
    const h = hash();
    await comTx((cx) =>
      criarRepositoriosPostgres(cx).refreshTokens.criar({
        usuarioId,
        familiaId,
        tokenHash: h,
        expiraEm: new Date('2027-01-01T00:00:00Z'),
        userAgent: 'teste',
        ip: '127.0.0.1',
      }),
    );
    const t = await comTx((cx) => criarRepositoriosPostgres(cx).refreshTokens.buscarPorHash(h));
    if (!t) throw new Error('token não criado');
    return t;
  }

  test('consumir é condicional: true, depois false', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    const t = await novoToken(u.id, crypto.randomUUID());
    const agora = new Date('2026-12-07T12:00:00Z');
    expect(await comTx((cx) => criarRepositoriosPostgres(cx).refreshTokens.consumir(t.id, agora))).toBe(true);
    expect(await comTx((cx) => criarRepositoriosPostgres(cx).refreshTokens.consumir(t.id, agora))).toBe(
      false,
    );
  });

  test('revogarFamilia e revogarTodasDoUsuario com exceção', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    const f1 = crypto.randomUUID();
    const f2 = crypto.randomUUID();
    const a = await novoToken(u.id, f1);
    const b = await novoToken(u.id, f1);
    const c = await novoToken(u.id, f2);
    const agora = new Date('2026-12-07T12:00:00Z');
    const n = await comTx((cx) =>
      criarRepositoriosPostgres(cx).refreshTokens.revogarTodasDoUsuario(u.id, agora, { familiaId: f1 }),
    );
    expect(n).toBe(1);
    const lerC = await comTx((cx) => criarRepositoriosPostgres(cx).refreshTokens.buscarPorHash(c.tokenHash));
    const lerA = await comTx((cx) => criarRepositoriosPostgres(cx).refreshTokens.buscarPorHash(a.tokenHash));
    expect(lerC?.revogadoEm).not.toBeNull();
    expect(lerA?.revogadoEm).toBeNull();
    const m = await comTx((cx) => criarRepositoriosPostgres(cx).refreshTokens.revogarFamilia(f1, agora));
    expect(m).toBe(2);
    const lerB = await comTx((cx) => criarRepositoriosPostgres(cx).refreshTokens.buscarPorHash(b.tokenHash));
    expect(lerB?.revogadoEm?.toISOString()).toBe(agora.toISOString());
  });
});

describe('ConviteRepositorioPostgres', () => {
  const agora = new Date('2026-12-07T12:00:00Z');
  const futuro = new Date('2026-12-14T12:00:00Z');

  async function novoConvite(criadoPor: number, expiraEm = futuro, email = `c-${uid()}@teste.dev`) {
    const tokenHash = hash();
    const c = await comTx((cx) =>
      criarRepositoriosPostgres(cx).convites.criar({ email, papel: 'USER', tokenHash, expiraEm, criadoPor }),
    );
    return { c, email, tokenHash };
  }

  test('marcarUsado é condicional; revogado não marca', async () => {
    const { pool } = await obterBancoDeTeste();
    const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
    const novo = await criarUsuarioDeTeste(pool);
    const { c } = await novoConvite(admin.id);
    expect(
      await comTx((cx) => criarRepositoriosPostgres(cx).convites.marcarUsado(c.id, novo.id, agora)),
    ).toBe(true);
    expect(
      await comTx((cx) => criarRepositoriosPostgres(cx).convites.marcarUsado(c.id, novo.id, agora)),
    ).toBe(false);
    const { c: c2 } = await novoConvite(admin.id);
    await comTx((cx) => criarRepositoriosPostgres(cx).convites.revogar(c2.id, agora));
    expect(
      await comTx((cx) => criarRepositoriosPostgres(cx).convites.marcarUsado(c2.id, novo.id, agora)),
    ).toBe(false);
  });

  test('reemitir troca o hash e zera revogado_em', async () => {
    const { pool } = await obterBancoDeTeste();
    const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
    const { c, tokenHash } = await novoConvite(admin.id);
    await comTx((cx) => criarRepositoriosPostgres(cx).convites.revogar(c.id, agora));
    const novoHash = hash();
    const r = await comTx((cx) =>
      criarRepositoriosPostgres(cx).convites.reemitir(c.id, { tokenHash: novoHash, expiraEm: futuro }),
    );
    expect(r.tokenHash).toBe(novoHash);
    expect(r.revogadoEm).toBeNull();
    expect(
      await comTx((cx) => criarRepositoriosPostgres(cx).convites.buscarPorTokenHash(tokenHash)),
    ).toBeNull();
    expect(
      (await comTx((cx) => criarRepositoriosPostgres(cx).convites.buscarPorTokenHash(novoHash)))?.id,
    ).toBe(c.id);
  });

  test('existePendente ignora expirados, revogados e usados', async () => {
    const { pool } = await obterBancoDeTeste();
    const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
    const novo = await criarUsuarioDeTeste(pool);
    const existe = (email: string) =>
      comTx((cx) => criarRepositoriosPostgres(cx).convites.existePendente(email, agora));

    const ok1 = await novoConvite(admin.id);
    expect(await existe(ok1.email)).toBe(true);

    const exp = await novoConvite(admin.id, new Date('2026-12-01T00:00:00Z'));
    expect(await existe(exp.email)).toBe(false);

    const rev = await novoConvite(admin.id);
    await comTx((cx) => criarRepositoriosPostgres(cx).convites.revogar(rev.c.id, agora));
    expect(await existe(rev.email)).toBe(false);

    const usado = await novoConvite(admin.id);
    await comTx((cx) => criarRepositoriosPostgres(cx).convites.marcarUsado(usado.c.id, novo.id, agora));
    expect(await existe(usado.email)).toBe(false);
  });
});

describe('ResetSenhaRepositorioPostgres', () => {
  test('invalidarPendentes impede consumir token anterior', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    const h = hash();
    await comTx((cx) =>
      criarRepositoriosPostgres(cx).resetSenha.criar({
        usuarioId: u.id,
        tokenHash: h,
        expiraEm: new Date('2026-12-07T13:00:00Z'),
      }),
    );
    const antigo = await comTx((cx) => criarRepositoriosPostgres(cx).resetSenha.buscarPorHash(h));
    if (!antigo) throw new Error('reset não criado');
    await comTx((cx) =>
      criarRepositoriosPostgres(cx).resetSenha.invalidarPendentes(u.id, new Date('2026-12-07T12:00:00Z')),
    );
    expect(
      await comTx((cx) => criarRepositoriosPostgres(cx).resetSenha.consumir(antigo.id, new Date())),
    ).toBe(false);
  });

  test('consumir é condicional: true, depois false', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    const h = hash();
    await comTx((cx) =>
      criarRepositoriosPostgres(cx).resetSenha.criar({
        usuarioId: u.id,
        tokenHash: h,
        expiraEm: new Date('2026-12-07T13:00:00Z'),
      }),
    );
    const t = await comTx((cx) => criarRepositoriosPostgres(cx).resetSenha.buscarPorHash(h));
    expect(
      await comTx((cx) => criarRepositoriosPostgres(cx).resetSenha.consumir(t?.id ?? 0, new Date())),
    ).toBe(true);
    expect(
      await comTx((cx) => criarRepositoriosPostgres(cx).resetSenha.consumir(t?.id ?? 0, new Date())),
    ).toBe(false);
  });
});

describe('consultarAcesso', () => {
  test('devolve status, papel e limites (nulos sem ajuste); id inexistente devolve null', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool);
    expect(await consultarAcesso(pool, u.id)).toEqual({
      status: 'ATIVO',
      papel: 'USER',
      limiteTokenMinuto: null,
      limiteTokenDia: null,
      tokensValidosApos: null,
    });
    expect(await consultarAcesso(pool, -1)).toBeNull();
  });
});

describe('AuditoriaConsultaPostgres', () => {
  test('listar pagina em ordem decrescente com nome do ator', async () => {
    const { pool } = await obterBancoDeTeste();
    const u = await criarUsuarioDeTeste(pool, { nome: 'Ator Auditoria' });
    await comTx(async (cx) => {
      const aud = new AuditorPostgres(cx);
      for (const alvo of [1, 2, 3]) {
        await aud.registrar({
          acao: ACOES_AUDITORIA.AUTH_LOGIN_OK,
          atorId: u.id,
          detalhe: { n: alvo },
          ip: '127.0.0.1',
        });
      }
    });
    const r = await comTx((cx) => criarRepositoriosPostgres(cx).auditoria.listar({ pagina: 1, tamanho: 2 }));
    expect(r.itens).toHaveLength(2);
    expect(r.total).toBeGreaterThanOrEqual(3);
    expect(r.itens[0]?.ator?.nome).toBe('Ator Auditoria');
    expect(r.itens[0]?.detalhe).toEqual({ n: 3 });
    expect(r.itens[1]?.detalhe).toEqual({ n: 2 });
    expect(r.itens[0]?.ip).toBe('127.0.0.1');
  });
});
