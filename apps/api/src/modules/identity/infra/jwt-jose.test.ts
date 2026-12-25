import { describe, expect, test } from 'bun:test';
import { SignJWT } from 'jose';
import { relogioFixo } from '../../../shared-kernel/relogio';
import { EmissorJwt } from './jwt-jose';

const SEGREDO = 'segredo-de-teste-com-mais-de-32-caracteres';
const relogio = relogioFixo('2026-12-07T12:00:00Z');
const chave = (s: string) => new TextEncoder().encode(s);

describe('EmissorJwt', () => {
  const emissor = new EmissorJwt(SEGREDO, relogio);

  test('RNF-02: emite com 15 min e verifica', async () => {
    const { token, expiraEm } = await emissor.emitir({ usuarioId: 7, papel: 'USER' });
    expect(expiraEm.toISOString()).toBe('2026-12-07T12:15:00.000Z');
    const v = await emissor.verificar(token);
    expect(v).toEqual({
      usuarioId: 7,
      papel: 'USER',
      jti: expect.stringMatching(/^[0-9a-f-]{36}$/),
      emitidoEm: new Date('2026-12-07T12:00:00Z'),
    });
  });

  test('expirado (12:15:01) devolve null', async () => {
    const { token } = await emissor.emitir({ usuarioId: 7, papel: 'USER' });
    const tarde = new EmissorJwt(SEGREDO, relogioFixo('2026-12-07T12:15:01Z'));
    expect(await tarde.verificar(token)).toBeNull();
  });

  test('outro segredo devolve null', async () => {
    const { token } = await emissor.emitir({ usuarioId: 7, papel: 'USER' });
    const outro = new EmissorJwt('outro-segredo-com-mais-de-32-caracteres!', relogio);
    expect(await outro.verificar(token)).toBeNull();
  });

  test('alg none devolve null', async () => {
    const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const agora = Math.floor(relogio.agora().getTime() / 1000);
    const token = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ sub: '7', papel: 'ADMIN', jti: 'x', iat: agora, exp: agora + 900 })}.`;
    expect(await emissor.verificar(token)).toBeNull();
  });

  test('T2-O8 D1: SUPORTE e FINANCEIRO são papéis válidos no token', async () => {
    for (const papel of ['SUPORTE', 'FINANCEIRO'] as const) {
      const { token } = await emissor.emitir({ usuarioId: 7, papel });
      expect((await emissor.verificar(token))?.papel).toBe(papel);
    }
  });

  test('papel desconhecido devolve null mesmo assinado corretamente', async () => {
    const agora = Math.floor(relogio.agora().getTime() / 1000);
    const token = await new SignJWT({ papel: 'ROOT' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('7')
      .setJti(crypto.randomUUID())
      .setIssuedAt(agora)
      .setExpirationTime(agora + 900)
      .sign(chave(SEGREDO));
    expect(await emissor.verificar(token)).toBeNull();
  });

  test('sub inválido e lixo devolvem null', async () => {
    const agora = Math.floor(relogio.agora().getTime() / 1000);
    const token = await new SignJWT({ papel: 'USER' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('-3')
      .setJti(crypto.randomUUID())
      .setIssuedAt(agora)
      .setExpirationTime(agora + 900)
      .sign(chave(SEGREDO));
    expect(await emissor.verificar(token)).toBeNull();
    expect(await emissor.verificar('lixo')).toBeNull();
  });

  test('token sem exp devolve null', async () => {
    const agora = Math.floor(relogio.agora().getTime() / 1000);
    const token = await new SignJWT({ papel: 'USER' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('7')
      .setJti(crypto.randomUUID())
      .setIssuedAt(agora)
      .sign(chave(SEGREDO));
    expect(await emissor.verificar(token)).toBeNull();
  });

  test('sub não canônico (7.0) e token sem jti devolvem null', async () => {
    const agora = Math.floor(relogio.agora().getTime() / 1000);
    const assinar = (sub: string, jti?: string) => {
      const b = new SignJWT({ papel: 'USER' })
        .setProtectedHeader({ alg: 'HS256' })
        .setSubject(sub)
        .setIssuedAt(agora)
        .setExpirationTime(agora + 900);
      return (jti ? b.setJti(jti) : b).sign(chave(SEGREDO));
    };
    expect(await emissor.verificar(await assinar('7.0', crypto.randomUUID()))).toBeNull();
    expect(await emissor.verificar(await assinar('07', crypto.randomUUID()))).toBeNull();
    expect(await emissor.verificar(await assinar('7'))).toBeNull();
  });
});
