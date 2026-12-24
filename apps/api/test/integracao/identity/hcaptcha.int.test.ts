import { afterAll, describe, expect, test } from 'bun:test';
import { VerificadorHCaptcha } from '../../../src/modules/identity/infra/hcaptcha';

let recebido = '';
let resposta: () => Response | Promise<Response> = () => Response.json({ success: true });
const servidor = Bun.serve({
  port: 0,
  async fetch(req) {
    recebido = await req.text();
    return resposta();
  },
});
afterAll(() => servidor.stop(true));

function montar(url = `http://localhost:${servidor.port}`) {
  const avisos: string[] = [];
  const v = new VerificadorHCaptcha({
    chavePublica: 'site',
    segredo: 'segredo-do-captcha',
    url,
    prazoMs: 100,
    aviso: (m, extra) => void avisos.push(JSON.stringify([m, extra])),
  });
  return { v, avisos };
}

describe('VerificadorHCaptcha', () => {
  test('T2-O6 CA-A01: aceita só o token que o serviço confirma; token vazio nem consulta', async () => {
    const { v } = montar();
    expect(await v.verificar('tok')).toBe(true);
    expect(recebido).toBe('secret=segredo-do-captcha&sitekey=site&response=tok');
    resposta = () => Response.json({ success: false });
    expect(await v.verificar('tok')).toBe(false);
    recebido = '';
    expect(await v.verificar('')).toBe(false);
    expect(recebido).toBe('');
  });

  test('T2-O6 CA-A04: fora do ar, lento ou com resposta estranha recusa e o log não leva o token', async () => {
    const casos: (() => Response | Promise<Response>)[] = [
      () => new Response('x', { status: 503 }),
      () => Response.json({ outro: 1 }),
      () => new Promise((r) => setTimeout(() => r(Response.json({ success: true })), 300)),
    ];
    for (const caso of casos) {
      resposta = caso;
      const { v, avisos } = montar();
      expect(await v.verificar('token-secreto')).toBe(false);
      expect(avisos).toHaveLength(1);
      expect(avisos[0]).not.toContain('token-secreto');
      expect(avisos[0]).not.toContain('segredo-do-captcha');
    }
    const { v, avisos } = montar('http://localhost:1');
    expect(await v.verificar('token-secreto')).toBe(false);
    expect(avisos).toHaveLength(1);
  });
});
