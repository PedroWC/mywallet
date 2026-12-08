import { Hono } from 'hono';

/** `/ready` responde 503 se a prontidão falhar, lançar ou não responder em `timeoutMs`. */
export function rotasSaude(prontidao: () => Promise<boolean>, timeoutMs = 2000): Hono {
  const r = new Hono();
  r.get('/health', (c) => c.json({ status: 'ok' }));
  r.get('/ready', async (c) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const prazo = new Promise<boolean>((resolver) => {
      timer = setTimeout(() => resolver(false), timeoutMs);
    });
    let pronto = false;
    try {
      pronto = await Promise.race([prontidao(), prazo]);
    } catch {
      pronto = false;
    } finally {
      clearTimeout(timer);
    }
    return pronto ? c.json({ status: 'pronto' }) : c.json({ status: 'indisponivel' }, 503);
  });
  return r;
}
