import { describe, expect, test } from 'bun:test';
import type { ExportacaoDadosDto } from '@extrato/shared';
import { pedir } from '../../support/cadastro';
import { cadastroPronto } from '../../support/identity';
import { consultar, obterBancoDeTeste } from '../../support/postgres';
import { criarAppDeTeste, criarUsuarioDeTeste, emitirAccessToken } from '../../support/usuarios';

async function montar() {
  const { pool } = await obterBancoDeTeste();
  const u = await criarUsuarioDeTeste(pool);
  const token = await emitirAccessToken(u);
  const comVersao = async (versao: string) => {
    const app = await criarAppDeTeste({ cadastro: cadastroPronto(versao) });
    return {
      app,
      necessario: async () => (await pedir(app, 'GET', '/eu', { token })).corpo.aceiteNecessario,
      aceitar: (corpo: object) => pedir(app, 'POST', '/eu/termos/aceitar', { corpo, token }),
    };
  };
  return { pool, u, token, comVersao };
}
const v = (versao: string) => ({ versaoTermos: versao, versaoPrivacidade: versao });

describe('A5: termos e privacidade com aceite versionado (RN-TER-01, RN-TER-02)', () => {
  test('T2-O6 CA-T02: aceiteNecessario fica verdadeiro até aceitar, e volta com a versão nova', async () => {
    const m = await montar();
    const v1 = await m.comVersao('v1');
    const login = await pedir(v1.app, 'POST', '/auth/login', {
      corpo: { email: m.u.email, senha: m.u.senha },
    });
    expect(login.corpo.usuario).toMatchObject({ aceiteNecessario: true });
    expect(await v1.necessario()).toBe(true);
    expect((await v1.aceitar(v('v1'))).status).toBe(204);
    expect(await v1.necessario()).toBe(false);
    const v2 = await m.comVersao('v2');
    expect(await v2.necessario()).toBe(true);
    const antiga = await v2.aceitar(v('v1'));
    expect([antiga.status, antiga.corpo.code]).toEqual([422, 'ACEITE_OBRIGATORIO']);
    expect((await v2.aceitar({ versaoTermos: 'v2' })).status).toBe(422);
    expect((await v2.aceitar(v('v2'))).status).toBe(204);
    expect(await v2.necessario()).toBe(false);
  });

  test('T2-O6 CA-T02: sem termo vigente ninguém é cobrado do aceite', async () => {
    const m = await montar();
    const app = await criarAppDeTeste();
    expect((await pedir(app, 'GET', '/eu', { token: m.token })).corpo.aceiteNecessario).toBe(false);
    expect((await pedir(app, 'GET', '/termos')).status).toBe(404);
  });

  test('T2-O6 CA-T03: grava tipo, versão e data uma vez só, sem IP, e a exportação inclui', async () => {
    const m = await montar();
    const app = await m.comVersao('v1');
    await app.aceitar(v('v1'));
    await app.aceitar(v('v1'));
    const linhas = await consultar(m.pool, 'SELECT * FROM aceite_termos WHERE usuario_id = :u', {
      u: m.u.id,
    });
    const eventos = await consultar(
      m.pool,
      `SELECT detalhe FROM auditoria WHERE acao = 'TERMOS_ACEITOS' AND (alvo_id = :u OR ator_id = :u)`,
      { u: m.u.id },
    );
    expect(eventos.length).toBeGreaterThan(0);
    expect(JSON.stringify(eventos)).not.toContain('@');
    expect(linhas).toHaveLength(2);
    expect(Object.keys(linhas[0] as object).sort()).toEqual([
      'ACEITO_EM',
      'ID',
      'TIPO',
      'USUARIO_ID',
      'VERSAO',
    ]);
    const exp = await pedir(app.app, 'GET', '/eu/exportacao', { token: m.token });
    const { dados } = exp.corpo as unknown as ExportacaoDadosDto;
    expect(dados.aceitesTermos).toEqual([
      { tipo: 'PRIVACIDADE', versao: 'v1', aceitoEm: expect.any(String) },
      { tipo: 'TERMOS', versao: 'v1', aceitoEm: expect.any(String) },
    ]);
  });

  test('T2-O6 CA-T03: o aceite é só do dono do token; sem credencial responde 401', async () => {
    const m = await montar();
    const app = await m.comVersao('v1');
    await app.aceitar(v('v1'));
    const outro = await emitirAccessToken(await criarUsuarioDeTeste(m.pool));
    expect((await pedir(app.app, 'GET', '/eu', { token: outro })).corpo.aceiteNecessario).toBe(true);
    expect((await pedir(app.app, 'POST', '/eu/termos/aceitar', { corpo: v('v1') })).status).toBe(401);
  });

  test('os textos vigentes são públicos', async () => {
    const { app } = await (await montar()).comVersao('v1');
    expect((await pedir(app, 'GET', '/termos')).corpo).toEqual({ versao: 'v1', texto: '# Termos' });
    expect((await pedir(app, 'GET', '/privacidade')).corpo.versao).toBe('v1');
  });
});
