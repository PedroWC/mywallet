import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { ipDoCliente } from './ip';

async function ler(headers: Record<string, string>): Promise<string | null> {
  const a = new Hono();
  a.get('/', (c) => c.json({ ip: ipDoCliente(c) }));
  return (await (await a.request('/', { headers })).json()).ip;
}

describe('ipDoCliente', () => {
  test('lê X-Real-IP com trim', async () => {
    expect(await ler({ 'X-Real-IP': ' 203.0.113.9 ' })).toBe('203.0.113.9');
  });
  test('ausente ou vazio → null; ignora X-Forwarded-For', async () => {
    expect(await ler({})).toBeNull();
    expect(await ler({ 'X-Real-IP': '   ' })).toBeNull();
    expect(await ler({ 'X-Forwarded-For': '1.2.3.4' })).toBeNull();
  });
});
