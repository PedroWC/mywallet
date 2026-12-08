import { Hono } from 'hono';

export function rotasSaude(prontidao: () => Promise<boolean>): Hono {
  const r = new Hono();
  r.get('/health', (c) => c.json({ status: 'ok' }));
  r.get('/ready', async (c) => {
    let pronto = false;
    try {
      pronto = await prontidao();
    } catch {
      pronto = false;
    }
    return pronto ? c.json({ status: 'pronto' }) : c.json({ status: 'indisponivel' }, 503);
  });
  return r;
}
