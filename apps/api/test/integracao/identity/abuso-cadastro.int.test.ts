import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { ContadorDeTaxaEmMemoria } from '../../../src/infra/contador-de-taxa-memoria';
import { definirModo, pedir, restaurarCadastro } from '../../support/cadastro';
import { CAPTCHA_OK, cadastroPronto } from '../../support/identity';
import { consultar, obterBancoDeTeste } from '../../support/postgres';
import { criarAppDeTeste } from '../../support/usuarios';

const unico = () => crypto.randomUUID().slice(0, 8);

async function montar(opcoes: Parameters<typeof criarAppDeTeste>[0] = {}) {
  const app = await criarAppDeTeste({ cadastro: cadastroPronto(), ...opcoes });
  const entrar = (email: string, extra: object = {}, ip?: string) =>
    pedir(app, 'POST', '/cadastro/lista-de-espera', {
      corpo: { email, versaoPrivacidade: 'v1', tokenCaptcha: CAPTCHA_OK, ...extra },
      ...(ip ? { ip } : {}),
    });
  return { app, entrar };
}
const gravado = async (email: string) =>
  (
    await consultar((await obterBancoDeTeste()).pool, 'SELECT id FROM lista_de_espera WHERE email = :e', {
      e: email,
    })
  ).length;

describe('A4: proteção contra abuso no cadastro (RN-CAD-02)', () => {
  beforeEach(async () => definirModo((await obterBancoDeTeste()).pool, 'LISTA_DE_ESPERA'));
  afterEach(async () => restaurarCadastro((await obterBancoDeTeste()).pool));

  test('T2-O6 CA-A01: CAPTCHA inválido ou ausente recusa e nada é gravado', async () => {
    const m = await montar();
    for (const tokenCaptcha of ['errado', '', undefined]) {
      const email = `a@${unico()}.com`;
      const r = await m.entrar(email, { tokenCaptcha });
      expect([r.status, r.corpo.code]).toEqual([422, 'CAPTCHA_INVALIDO']);
      expect(await gravado(email)).toBe(0);
    }
  });

  test('T2-O6 CA-A02: e-mail descartável recusa', async () => {
    const r = await (await montar()).entrar(`${unico()}@mailinator.com`);
    expect([r.status, r.corpo.code]).toEqual([422, 'EMAIL_DESCARTAVEL']);
  });

  test('T2-O6 CA-T01: sem o aceite, ou com versão antiga, recusa', async () => {
    const m = await montar();
    for (const versaoPrivacidade of [undefined, 'v0']) {
      const r = await m.entrar(`a@${unico()}.com`, { versaoPrivacidade });
      expect([r.status, r.corpo.code]).toEqual([422, 'ACEITE_OBRIGATORIO']);
    }
  });

  test('T2-O6 CA-A03: o 6º pedido do mesmo IP em uma hora responde 429', async () => {
    const m = await montar();
    const status: number[] = [];
    for (let i = 0; i < 6; i++) status.push((await m.entrar(`a@${unico()}.com`, {}, '203.0.113.60')).status);
    expect(status).toEqual([202, 202, 202, 202, 202, 429]);
  });

  test('T2-O6 CA-A03: o 4º pedido do mesmo domínio na hora e o 4º do mesmo e-mail no dia respondem 429', async () => {
    const m = await montar();
    const dominio = `${unico()}.com`;
    const porDominio: number[] = [];
    for (let i = 0; i < 4; i++) porDominio.push((await m.entrar(`p${i}@${dominio}`)).status);
    expect(porDominio).toEqual([202, 202, 202, 429]);

    const folgado = await montar({
      cadastro: {
        ...cadastroPronto(),
        limites: { porDominioHora: 100, porProvedorHora: 100, porEmailDia: 3 },
      },
    });
    const email = `a@${unico()}.com`;
    const respostas = [];
    for (let i = 0; i < 4; i++) respostas.push(await folgado.entrar(email));
    expect(respostas.map((r) => r.status)).toEqual([202, 202, 202, 429]);
    expect(respostas[3]?.corpo.code).toBe('MUITAS_REQUISICOES');
  });

  test('T2-O6 CA-A03: CAPTCHA inválido não gasta a cota do e-mail nem do domínio de outra pessoa', async () => {
    const m = await montar();
    const email = `vitima@${unico()}.com`;
    for (let i = 0; i < 5; i++) await m.entrar(email, { tokenCaptcha: 'errado' });
    expect((await m.entrar(email)).status).toBe(202);
  });

  test('T2-O6 E2: contador fora do ar fecha o pedido de cadastro', async () => {
    const contador = new ContadorDeTaxaEmMemoria();
    contador.somar = () => Promise.reject(new Error('banco fora'));
    const m = await montar({ contador });
    const email = `a@${unico()}.com`;
    expect((await m.entrar(email)).status).toBe(500);
    expect(await gravado(email)).toBe(0);
  });
});
