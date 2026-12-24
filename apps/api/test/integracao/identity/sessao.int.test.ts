import { describe, expect, test } from 'bun:test';
import type { Pool } from '../../../src/infra/postgres/pool';
import { Entrar } from '../../../src/modules/identity/application/entrar';
import { RenovarSessao } from '../../../src/modules/identity/application/renovar-sessao';
import { Sair } from '../../../src/modules/identity/application/sair';
import {
  type Desfecho,
  JANELA_REUSO_REFRESH_MS,
  type SessaoEmitida,
} from '../../../src/modules/identity/application/sessao';
import type { RepositorioRefreshTokens } from '../../../src/modules/identity/domain/repositorios';
import { criarRepositoriosPostgres } from '../../../src/modules/identity/infra/repositorios-postgres';
import type { Result } from '../../../src/shared-kernel';
import { criarBarreira } from '../../support/esperar';
import { casoDeUso, ctxAnonimo, montarDepsDeTeste } from '../../support/identity';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';
import { relogioAjustavel } from '../../support/relogio';
import { criarUsuarioDeTeste, type UsuarioDeTeste } from '../../support/usuarios';

const DIA = 86_400_000;

type LinhaAuditoria = {
  ACAO: string;
  ATOR_ID: number | null;
  ALVO_ID: number | null;
  DETALHE: string | null;
};

const auditoria = (pool: Pool, where: string, binds: Record<string, unknown>) =>
  consultar<LinhaAuditoria>(
    pool,
    `SELECT acao, ator_id, alvo_id, detalhe FROM auditoria WHERE ${where} ORDER BY id`,
    binds,
  );

const ipAleatorio = () =>
  `10.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}.${Math.floor(Math.random() * 255)}`;

function sessaoDe(r: Result<Desfecho<SessaoEmitida>>): SessaoEmitida {
  if (!r.ok) throw new Error(`falha inesperada: ${r.erro.code}`);
  if (r.valor.tipo !== 'SUCESSO') throw new Error(`recusado: ${r.valor.erro.code}`);
  return r.valor.valor;
}

function codigoRecusado(r: Result<Desfecho<SessaoEmitida>>): string {
  if (!r.ok) throw new Error(`falha inesperada: ${r.erro.code}`);
  if (r.valor.tipo !== 'RECUSADO') throw new Error('esperava RECUSADO');
  return r.valor.erro.code;
}

/** Repositório que, depois de `buscarPorHash`, espera a barreira antes de devolver o token. */
function comBarreira(
  base: RepositorioRefreshTokens,
  barreira: ReturnType<typeof criarBarreira>,
): RepositorioRefreshTokens {
  return new Proxy(base, {
    get(alvo, prop, receptor) {
      if (prop !== 'buscarPorHash') {
        const v = Reflect.get(alvo, prop, receptor);
        return typeof v === 'function' ? v.bind(alvo) : v;
      }
      return async (hash: string) => {
        const rt = await alvo.buscarPorHash(hash);
        await barreira.chegar();
        return rt;
      };
    },
  });
}

async function montar() {
  const { pool } = await obterBancoDeTeste();
  const relogio = relogioAjustavel('2026-12-07T12:00:00Z');
  const deps = montarDepsDeTeste(pool, relogio);
  const entrar = casoDeUso(Entrar, pool, deps);
  const renovar = casoDeUso(RenovarSessao, pool, deps);
  const sair = casoDeUso(Sair, pool, deps);
  const login = (u: Pick<UsuarioDeTeste, 'email'>, senha: string, ip?: string) =>
    entrar.rodar({ email: u.email, senha, userAgent: 'teste' }, ctxAnonimo(ip));
  const renovacao = (refreshToken: string) =>
    renovar.rodar({ refreshToken, userAgent: 'teste' }, ctxAnonimo());
  return { pool, relogio, deps, entrar, renovar, sair, login, renovacao };
}

describe('Entrar (HU-01)', () => {
  test('HU-01 #1: e-mail com espaços e maiúsculas entra; expirações, último login e auditoria', async () => {
    const { pool, entrar } = await montar();
    const u = await criarUsuarioDeTeste(pool, { nome: 'Ana' });
    const r = await entrar.rodar(
      { email: `  ${u.email.toUpperCase()} `, senha: u.senha, userAgent: 'Mozilla' },
      ctxAnonimo('10.1.1.1'),
    );
    const s = sessaoDe(r);
    expect(s.refreshExpiraEm.toISOString()).toBe('2027-01-06T12:00:00.000Z');
    expect(s.accessExpiraEm.toISOString()).toBe('2026-12-07T12:15:00.000Z');
    expect(s.refreshToken).toHaveLength(43);
    expect(s.accessToken.split('.')).toHaveLength(3);
    expect(s.usuario).toEqual({
      id: u.id,
      nome: 'Ana',
      email: u.email,
      papel: 'USER',
      aceiteNecessario: false,
    });

    const [linha] = await consultar<{ ULTIMO_LOGIN_EM: Date }>(
      pool,
      'SELECT ultimo_login_em FROM usuario WHERE id = :id',
      { id: u.id },
    );
    expect(linha?.ULTIMO_LOGIN_EM.toISOString()).toBe('2026-12-07T12:00:00.000Z');

    const [rt] = await consultar<{ N: number; UA: string; IP: string }>(
      pool,
      'SELECT COUNT(*) OVER () AS n, user_agent AS ua, ip FROM refresh_token WHERE usuario_id = :id',
      { id: u.id },
    );
    expect(rt).toEqual({ N: 1, UA: 'Mozilla', IP: '10.1.1.1' });

    const eventos = await auditoria(pool, 'ator_id = :id', { id: u.id });
    expect(eventos.map((e) => e.ACAO)).toEqual(['AUTH_LOGIN_OK']);
  });

  test('HU-01 #2: senha errada e e-mail inexistente têm a mesma resposta', async () => {
    const { pool, login } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const ip = ipAleatorio();
    const errada = await login(u, 'senha-errada-123', ip);
    const inexistente = await login({ email: `Nao-Existe-${crypto.randomUUID()}@teste.dev` }, u.senha, ip);
    for (const r of [errada, inexistente]) {
      expect(r.ok).toBe(true);
      if (r.ok && r.valor.tipo === 'RECUSADO') {
        expect(r.valor.erro.code).toBe('CREDENCIAIS_INVALIDAS');
        expect(r.valor.erro.mensagem).toBe('E-mail ou senha inválidos.');
      } else {
        throw new Error('esperava RECUSADO');
      }
    }
    const eventos = await auditoria(pool, 'ip = :ip', { ip });
    expect(eventos.map((e) => [e.ACAO, e.ATOR_ID, e.ALVO_ID])).toEqual([
      ['AUTH_LOGIN_FALHA', null, u.id],
      ['AUTH_LOGIN_FALHA', null, null],
    ]);
    expect(eventos.map((e) => JSON.parse(e.DETALHE ?? '{}'))).toEqual([
      { motivo: 'SENHA_INCORRETA' },
      { motivo: 'EMAIL_DESCONHECIDO' },
    ]);
    expect(eventos.some((e) => e.DETALHE?.toLowerCase().includes('nao-existe'))).toBe(false);
  });

  test('T2-O1 CA-07 / RN-USR-14: a 4ª falha seguida do par impõe atraso de 1 s, que dobra; a senha certa entra depois', async () => {
    const { pool, relogio, login } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const ip = ipAleatorio();
    for (let i = 0; i < 4; i++) {
      expect(codigoRecusado(await login(u, 'senha-errada-123', ip))).toBe('CREDENCIAIS_INVALIDAS');
    }
    const quinta = await login(u, u.senha, ip);
    if (!quinta.ok || quinta.valor.tipo !== 'RECUSADO') throw new Error('esperava RECUSADO');
    expect(quinta.valor.erro.code).toBe('LOGIN_BLOQUEADO_TEMPORARIAMENTE');
    expect(quinta.valor.erro.detalhes?.segundosRestantes).toBe(1);

    relogio.avancar(1000);
    expect(codigoRecusado(await login(u, 'senha-errada-123', ip))).toBe('CREDENCIAIS_INVALIDAS');
    const sexta = await login(u, u.senha, ip);
    if (!sexta.ok || sexta.valor.tipo !== 'RECUSADO') throw new Error('esperava RECUSADO');
    expect(sexta.valor.erro.detalhes?.segundosRestantes).toBe(2);
    relogio.avancar(2000);
    sessaoDe(await login(u, u.senha, ip));

    // A conta nunca foi travada: nenhum bloqueio gravado nem auditado como bloqueio de conta.
    const [conta] = await consultar<{ B: Date | null }>(
      pool,
      'SELECT bloqueado_ate AS b FROM usuario WHERE id = :id',
      {
        id: u.id,
      },
    );
    expect(conta?.B).toBeNull();
    const bloqueios = await auditoria(pool, "alvo_id = :id AND acao = 'AUTH_LOGIN_BLOQUEIO_TEMPORARIO'", {
      id: u.id,
    });
    expect(bloqueios).toHaveLength(0);
  });

  test('T2-O1 CA-05: falhas do par (e-mail, IP) do atacante não impedem o dono de entrar de outro IP', async () => {
    const { pool, login } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const ipAtacante = ipAleatorio();
    for (let i = 0; i < 8; i++) await login(u, 'senha-errada-123', ipAtacante);
    expect(codigoRecusado(await login(u, u.senha, ipAtacante))).toBe('LOGIN_BLOQUEADO_TEMPORARIAMENTE');
    sessaoDe(await login(u, u.senha, ipAleatorio()));
  });

  test('IPv6 CA-04: trocar de endereço dentro do /64 não escapa do atraso', async () => {
    const { pool, login } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    for (let i = 1; i <= 4; i++) await login(u, 'senha-errada-123', `2001:db8:7:7::${i}`);
    expect(codigoRecusado(await login(u, u.senha, '2001:db8:7:7::5'))).toBe(
      'LOGIN_BLOQUEADO_TEMPORARIAMENTE',
    );
    sessaoDe(await login(u, u.senha, '2001:db8:7:8::5'));
  });

  test('T2-O1 CA-06: e-mail inexistente e e-mail existente com senha errada têm respostas idênticas, inclusive no atraso', async () => {
    const { pool, login } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const fantasma = { email: `fantasma-${crypto.randomUUID()}@teste.dev` };
    const ipA = ipAleatorio();
    const ipB = ipAleatorio();
    const sequencia = async (alvo: { email: string }, ip: string) => {
      const saidas: unknown[] = [];
      for (let i = 0; i < 6; i++) {
        const r = await login(alvo, 'senha-errada-123', ip);
        if (!r.ok || r.valor.tipo !== 'RECUSADO') throw new Error('esperava RECUSADO');
        saidas.push([r.valor.erro.code, r.valor.erro.mensagem, r.valor.erro.detalhes ?? null]);
      }
      return saidas;
    };
    expect(await sequencia(u, ipA)).toEqual(await sequencia(fantasma, ipB));
  });

  test('HU-01 #3: login certo no meio zera o contador do par', async () => {
    const { pool, relogio, login } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const ip = ipAleatorio();
    for (let i = 0; i < 4; i++) await login(u, 'senha-errada-123', ip);
    relogio.avancar(1000);
    sessaoDe(await login(u, u.senha, ip));
    for (let i = 0; i < 3; i++) {
      expect(codigoRecusado(await login(u, 'senha-errada-123', ip))).toBe('CREDENCIAIS_INVALIDAS');
    }
    sessaoDe(await login(u, u.senha, ip));
  });

  test('HU-01 #4: usuário BLOQUEADO com senha certa recebe CONTA_SUSPENSA', async () => {
    const { pool, login } = await montar();
    const u = await criarUsuarioDeTeste(pool, { status: 'BLOQUEADO' });
    const r = await login(u, u.senha);
    if (!r.ok || r.valor.tipo !== 'RECUSADO') throw new Error('esperava RECUSADO');
    expect(r.valor.erro.code).toBe('CONTA_SUSPENSA');
    expect(r.valor.erro.mensagem).toBe('Acesso suspenso. Fale com o administrador.');
    const eventos = await auditoria(pool, 'alvo_id = :id', { id: u.id });
    expect(eventos.map((e) => [e.ACAO, JSON.parse(e.DETALHE ?? '{}').motivo])).toEqual([
      ['AUTH_LOGIN_FALHA', 'CONTA_SUSPENSA'],
    ]);
  });
});

describe('RenovarSessao e Sair', () => {
  test('CA-05 / RN-USR-11: reuso de R1 depois da janela revoga a família inteira e audita AUTH_REFRESH_REUSO', async () => {
    const { pool, relogio, login, renovacao } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const s1 = sessaoDe(await login(u, u.senha));
    const s2 = sessaoDe(await renovacao(s1.refreshToken));
    expect(s2.refreshToken).not.toBe(s1.refreshToken);
    const familias = await consultar<{ F: string }>(
      pool,
      'SELECT DISTINCT familia_id AS f FROM refresh_token WHERE usuario_id = :id',
      { id: u.id },
    );
    expect(familias).toHaveLength(1);

    relogio.avancar(JANELA_REUSO_REFRESH_MS + 1_000);
    expect(codigoRecusado(await renovacao(s1.refreshToken))).toBe('SESSAO_INVALIDA');
    expect(codigoRecusado(await renovacao(s2.refreshToken))).toBe('SESSAO_INVALIDA');

    const reuso = await auditoria(pool, "alvo_id = :id AND acao = 'AUTH_REFRESH_REUSO'", { id: u.id });
    expect(reuso).toHaveLength(1);
    expect(JSON.parse(reuso[0]?.DETALHE ?? '{}')).toEqual({ familiaId: familias[0]?.F });
  });

  test('CA-04 / RN-USR-11: reuso do mesmo token dentro da janela emite sessão na mesma família e não revoga', async () => {
    const { pool, relogio, login, renovacao } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const s1 = sessaoDe(await login(u, u.senha));
    sessaoDe(await renovacao(s1.refreshToken));
    relogio.avancar(JANELA_REUSO_REFRESH_MS - 1_000);
    const retentativa = sessaoDe(await renovacao(s1.refreshToken));
    expect(retentativa.refreshToken).not.toBe(s1.refreshToken);

    const familias = await consultar<{ F: string }>(
      pool,
      'SELECT DISTINCT familia_id AS f FROM refresh_token WHERE usuario_id = :id',
      { id: u.id },
    );
    expect(familias).toHaveLength(1);
    const revogados = await consultar<{ N: number }>(
      pool,
      'SELECT COUNT(*) AS n FROM refresh_token WHERE usuario_id = :id AND revogado_em IS NOT NULL',
      { id: u.id },
    );
    expect(revogados[0]?.N).toBe(0);
    expect(await auditoria(pool, "alvo_id = :id AND acao = 'AUTH_REFRESH_REUSO'", { id: u.id })).toHaveLength(
      0,
    );
    // A sessão nova segue renovável.
    sessaoDe(await renovacao(retentativa.refreshToken));
  });

  test('RN-USR-11: reuso de token revogado (logout) continua recusado mesmo dentro da janela', async () => {
    const { pool, login, renovacao, sair } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const s1 = sessaoDe(await login(u, u.senha));
    sessaoDe(await renovacao(s1.refreshToken));
    await sair.rodar({ refreshToken: s1.refreshToken }, ctxAnonimo());
    expect(codigoRecusado(await renovacao(s1.refreshToken))).toBe('SESSAO_INVALIDA');
  });

  test('CA-04 / Review Focus 5: duas renovações simultâneas com R1 dentro da janela recebem sessão, sem revogar', async () => {
    const { pool, login, renovacao } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const s1 = sessaoDe(await login(u, u.senha));
    const resultados = await Promise.all([renovacao(s1.refreshToken), renovacao(s1.refreshToken)]);
    const sucessos = resultados.filter((r) => r.ok && r.valor.tipo === 'SUCESSO');
    expect(sucessos).toHaveLength(2);
    const [contagem] = await consultar<{ N: number }>(
      pool,
      'SELECT COUNT(*) AS n FROM refresh_token WHERE usuario_id = :id',
      { id: u.id },
    );
    expect(contagem?.N).toBe(3);
  });

  test('CA-04 / Review Focus 5: na corrida de verdade o perdedor também recebe sessão e nada é revogado', async () => {
    const { pool, deps, login, renovacao } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const s1 = sessaoDe(await login(u, u.senha));
    // As duas renovações leem o token ainda não usado e só então disputam o UPDATE condicional de
    // `consumir` (barreira de 2 logo depois de `buscarPorHash`): sem trava nem tempo chutado.
    const barreira = criarBarreira(2);
    const renovarNaCorrida = casoDeUso(RenovarSessao, pool, {
      ...deps,
      repos: (cx) => {
        const base = criarRepositoriosPostgres(cx);
        return { ...base, refreshTokens: comBarreira(base.refreshTokens, barreira) };
      },
    });
    const correr = () =>
      renovarNaCorrida.rodar({ refreshToken: s1.refreshToken, userAgent: 'teste' }, ctxAnonimo());
    const resultados = await Promise.all([correr(), correr()]);
    const vencedores = resultados.filter((r) => r.ok && r.valor.tipo === 'SUCESSO').map(sessaoDe);
    expect(vencedores).toHaveLength(2);
    expect(await auditoria(pool, "alvo_id = :id AND acao = 'AUTH_REFRESH_REUSO'", { id: u.id })).toHaveLength(
      0,
    );
    const vencedor = vencedores[0];
    if (!vencedor) throw new Error('sem vencedor');
    sessaoDe(await renovacao(vencedor.refreshToken));
  });

  test('refresh expirado (30 dias) é SESSAO_INVALIDA', async () => {
    const { pool, relogio, login, renovacao } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const s = sessaoDe(await login(u, u.senha));
    relogio.avancar(30 * DIA);
    expect(codigoRecusado(await renovacao(s.refreshToken))).toBe('SESSAO_INVALIDA');
  });

  test('renovar com token desconhecido é SESSAO_INVALIDA', async () => {
    const { renovacao } = await montar();
    expect(codigoRecusado(await renovacao('x'.repeat(43)))).toBe('SESSAO_INVALIDA');
  });

  test('usuário bloqueado depois do login não renova e a família é revogada', async () => {
    const { pool, relogio, login, renovacao } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const s = sessaoDe(await login(u, u.senha));
    await executar(pool, "UPDATE usuario SET status = 'BLOQUEADO' WHERE id = :id", { id: u.id });
    expect(codigoRecusado(await renovacao(s.refreshToken))).toBe('SESSAO_INVALIDA');
    const [rt] = await consultar<{ R: Date | null }>(
      pool,
      'SELECT revogado_em AS r FROM refresh_token WHERE usuario_id = :id',
      { id: u.id },
    );
    expect(rt?.R?.toISOString()).toBe(relogio.agora().toISOString());
  });

  test('Sair revoga a sessão e audita; sem token é ok sem auditoria', async () => {
    const { pool, login, renovacao, sair } = await montar();
    const u = await criarUsuarioDeTeste(pool);
    const s = sessaoDe(await login(u, u.senha));
    expect((await sair.rodar({ refreshToken: s.refreshToken }, ctxAnonimo())).ok).toBe(true);
    expect(codigoRecusado(await renovacao(s.refreshToken))).toBe('SESSAO_INVALIDA');
    const logout = await auditoria(pool, "ator_id = :id AND acao = 'AUTH_LOGOUT'", { id: u.id });
    expect(logout).toHaveLength(1);

    const ip = ipAleatorio();
    expect((await sair.rodar({ refreshToken: null }, ctxAnonimo(ip))).ok).toBe(true);
    expect(await auditoria(pool, 'ip = :ip', { ip })).toHaveLength(0);
  });
});
