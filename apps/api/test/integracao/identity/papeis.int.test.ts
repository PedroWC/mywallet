import { afterAll, describe, expect, test } from 'bun:test';
import type { Papel } from '../../../src/application/contexto';
import { PERMISSOES } from '../../../src/application/permissoes';
import type { AppComRotas } from '../../../src/infra/http/openapi/gerar';
import { prepararCatalogo, restaurarCobranca } from '../../support/billing';
import { pedir } from '../../support/cadastro';
import { linkDoUltimoEmail, MailFalso } from '../../support/identity';
import { consultar, executar, obterBancoDeTeste } from '../../support/postgres';
import {
  criarAppDeTeste,
  criarUsuarioDeTeste,
  emitirAccessToken,
  ROTAS_ADMIN,
  SENHA_PADRAO_TESTE,
} from '../../support/usuarios';

const PAPEIS: Papel[] = ['ADMIN', 'SUPORTE', 'FINANCEIRO', 'USER'];

afterAll(async () => {
  const { pool } = await obterBancoDeTeste();
  await restaurarCobranca(pool);
  await executar(pool, "DELETE FROM cupom WHERE codigo = 'ISOLAMENTO'");
});

describe('T2-O8 papéis administrativos (D1, RN-PAP)', () => {
  test('T2-O8 CA-P01: toda rota /admin registrada no app está na tabela de permissões do teste', async () => {
    const app = await criarAppDeTeste();
    const chave = (metodo: string, caminho: string) =>
      `${metodo} ${caminho.replace(/^\/api\/v1/, '').replace(/:\w+|\b\d+\b/g, '{}')}`;
    const registradas = (app as unknown as AppComRotas).routes
      .filter((r) => r.method !== 'ALL' && r.path.startsWith('/api/v1/admin/'))
      .map((r) => chave(r.method, r.path));
    const naTabela = ROTAS_ADMIN.map((r) => chave(r.metodo, r.caminho(1)));
    expect([...new Set(registradas)].sort()).toEqual([...new Set(naTabela)].sort());
  });

  for (const papel of PAPEIS) {
    test(`T2-O8 CA-P01: ${papel} alcança só as rotas das suas permissões`, async () => {
      const { pool } = await obterBancoDeTeste();
      const app = await criarAppDeTeste();
      const token = await emitirAccessToken(await criarUsuarioDeTeste(pool, { papel }));
      for (const r of ROTAS_ADMIN) {
        // Um alvo comum por rota: bloquear ou promover num pedido não muda o próximo.
        const alvo = await criarUsuarioDeTeste(pool);
        const res = await pedir(app, r.metodo, r.caminho(alvo.id), {
          token,
          ...(r.corpo === undefined ? {} : { corpo: r.corpo }),
        });
        const rotulo = `${papel} ${r.metodo} ${r.caminho(alvo.id)} → ${res.status} ${String(res.corpo.code)}`;
        expect(res.status, rotulo).not.toBe(401);
        expect(res.status, rotulo).not.toBe(500);
        expect(res.status === 403, rotulo).toBe(!PERMISSOES[papel].includes(r.permissao));
        if (res.status === 403) expect(res.corpo.code, rotulo).toBe('ACESSO_NEGADO');
      }
    });
  }

  test('T2-O8 CA-P01: sem a permissão, a recusa vem antes de validar o corpo', async () => {
    const { pool } = await obterBancoDeTeste();
    const app = await criarAppDeTeste();
    const token = await emitirAccessToken(await criarUsuarioDeTeste(pool, { papel: 'SUPORTE' }));
    const r = await pedir(app, 'POST', '/admin/cupons', { token, corpo: { lixo: true } });
    expect([r.status, r.corpo.code]).toEqual([403, 'ACESSO_NEGADO']);
  });

  test('T2-O8 RN-PAP-01: token de API de um SUPORTE não alcança rota administrativa', async () => {
    const { pool } = await obterBancoDeTeste();
    const app = await criarAppDeTeste();
    const suporte = await criarUsuarioDeTeste(pool, { papel: 'SUPORTE' });
    const criado = await pedir(app, 'POST', '/tokens-api', {
      token: await emitirAccessToken(suporte),
      corpo: { nome: 'agente', escopos: ['lancamentos:criar'], validadeDias: 30, senha: suporte.senha },
    });
    expect(criado.status, JSON.stringify(criado.corpo)).toBe(201);
    const r = await pedir(app, 'GET', '/admin/usuarios', { token: criado.corpo.token as string });
    expect(r.status).toBe(401);
  });

  test('T2-O8 D1: o convite de SUPORTE cria conta SUPORTE, mesmo se quem convidou deixou de ser ADMIN', async () => {
    const { pool } = await obterBancoDeTeste();
    const mail = new MailFalso();
    const app = await criarAppDeTeste({ mail });
    const admin = await criarUsuarioDeTeste(pool, { papel: 'ADMIN' });
    const email = `suporte-${crypto.randomUUID().slice(0, 8)}@teste.dev`;
    const criado = await pedir(app, 'POST', '/admin/convites', {
      token: await emitirAccessToken(admin),
      corpo: { email, papel: 'SUPORTE', validadeDias: 7 },
    });
    expect(criado.status).toBe(201);
    await executar(pool, "UPDATE usuario SET papel = 'USER' WHERE id = :id", { id: admin.id });
    const token = linkDoUltimoEmail(mail).split('/').at(-1);
    const aceite = await pedir(app, 'POST', `/convites/${token}/aceitar`, {
      corpo: { nome: 'Nova pessoa', senha: SENHA_PADRAO_TESTE },
    });
    expect(aceite.status).toBeLessThan(300);
    const [conta] = await consultar<{ PAPEL: string }>(pool, 'SELECT papel FROM usuario WHERE email = :e', {
      e: email,
    });
    expect(conta?.PAPEL).toBe('SUPORTE');
  });

  test('T2-O8 CA-P03: a resposta HTTP ao SUPORTE traz só emailEnviado e expiraEm; ao ADMIN, também o link', async () => {
    const { pool } = await obterBancoDeTeste();
    const app = await criarAppDeTeste({ mail: new MailFalso() });
    const alvo = await criarUsuarioDeTeste(pool);
    const chaves = async (papel: Papel) => {
      const token = await emitirAccessToken(await criarUsuarioDeTeste(pool, { papel }));
      const r = await pedir(app, 'POST', `/admin/usuarios/${alvo.id}/link-redefinicao`, { token });
      expect(r.status).toBe(201);
      return Object.keys(r.corpo).sort();
    };
    expect(await chaves('SUPORTE')).toEqual(['emailEnviado', 'expiraEm']);
    expect(await chaves('ADMIN')).toEqual(['emailEnviado', 'expiraEm', 'link']);
  });

  test('T2-O8 CA-P05: com a sessão aberta, a troca de papel vale no pedido seguinte', async () => {
    const { pool } = await obterBancoDeTeste();
    const app = await criarAppDeTeste();
    const conta = await criarUsuarioDeTeste(pool, { papel: 'SUPORTE' });
    const token = await emitirAccessToken(conta);
    const status = async (caminho: string) => (await pedir(app, 'GET', caminho, { token })).status;
    const mudar = (papel: Papel) =>
      executar(pool, 'UPDATE usuario SET papel = :papel WHERE id = :id', { papel, id: conta.id });
    expect([await status('/admin/usuarios'), await status('/admin/metricas')]).toEqual([200, 403]);
    await mudar('FINANCEIRO');
    expect([await status('/admin/usuarios'), await status('/admin/metricas')]).toEqual([200, 200]);
    await mudar('USER');
    expect([await status('/admin/usuarios'), await status('/admin/metricas')]).toEqual([403, 403]);
  });

  test('T2-O8 RN-PAP-02: FINANCEIRO registra pagamento só em conta USER, nunca na própria', async () => {
    const { pool } = await obterBancoDeTeste();
    const app = await criarAppDeTeste();
    const { pessoal } = await prepararCatalogo(pool);
    const financeiro = await criarUsuarioDeTeste(pool, { papel: 'FINANCEIRO' });
    const token = await emitirAccessToken(financeiro);
    const registrar = (id: number) =>
      pedir(app, 'POST', `/admin/usuarios/${id}/pagamentos`, {
        token,
        corpo: { planoId: pessoal, valorCentavos: 1500, recebidoEm: '2026-12-01T12:00:00Z' },
        cabecalhos: { 'Idempotency-Key': crypto.randomUUID() },
      });
    const cobrancas = async (id: number) =>
      (await consultar(pool, 'SELECT id FROM cobranca WHERE usuario_id = :id', { id })).length;
    for (const id of [
      financeiro.id,
      (await criarUsuarioDeTeste(pool, { papel: 'ADMIN' })).id,
      (await criarUsuarioDeTeste(pool, { papel: 'SUPORTE' })).id,
    ]) {
      const r = await registrar(id);
      expect([r.status, r.corpo.code]).toEqual([403, 'ACESSO_NEGADO']);
      expect(await cobrancas(id)).toBe(0);
    }
    const comum = await criarUsuarioDeTeste(pool);
    const r = await registrar(comum.id);
    expect(r.status, JSON.stringify(r.corpo)).toBe(201);
    expect(await cobrancas(comum.id)).toBe(1);
  });
});
