import { describe, expect, test } from 'bun:test';
import { Hono } from 'hono';
import { criarChaveDoIp, ipDoCliente } from './ip';

async function ler(headers: Record<string, string>): Promise<string | null> {
  const a = new Hono();
  a.get('/', (c) => c.json({ ip: ipDoCliente(c) }));
  return (await (await a.request('/', { headers })).json()).ip;
}

describe('criarChaveDoIp', () => {
  const chave = async (ip?: string) => {
    const a = new Hono();
    const daRota = criarChaveDoIp({ warn: () => {} })('login');
    a.get('/', (c) => c.text(daRota(c)));
    return (await a.request('/', { headers: ip === undefined ? {} : { 'X-Real-IP': ip } })).text();
  };

  test('IPv6 CA-01, CA-02: vale o bloco /64, e blocos diferentes não se misturam', async () => {
    expect(await chave('2001:db8:1:2::9')).toBe('login:2001:db8:1:2::/64');
    expect(await chave(' 2001:DB8:1:2:ffff::1 ')).toBe('login:2001:db8:1:2::/64');
    expect(await chave('2001:db8:1:3::9')).toBe('login:2001:db8:1:3::/64');
  });
  test('IPv6 CA-03, CA-06: IPv4 e IPv4 mapeado iguais; sem cabeçalho, o balde compartilhado', async () => {
    expect(await chave('203.0.113.9')).toBe('login:203.0.113.9');
    expect(await chave('::ffff:203.0.113.9')).toBe('login:203.0.113.9');
    expect(await chave()).toBe('login:sem-ip');
  });
});

describe('ipDoCliente', () => {
  test('lê X-Real-IP com trim', async () => {
    expect(await ler({ 'X-Real-IP': ' 203.0.113.9 ' })).toBe('203.0.113.9');
  });
  test('IPv6 CA-05: devolve o endereço completo, para auditoria e sessão', async () => {
    expect(await ler({ 'X-Real-IP': '2001:db8:1:2::9' })).toBe('2001:db8:1:2::9');
  });
  test('ausente ou vazio → null; ignora X-Forwarded-For', async () => {
    expect(await ler({})).toBeNull();
    expect(await ler({ 'X-Real-IP': '   ' })).toBeNull();
    expect(await ler({ 'X-Forwarded-For': '1.2.3.4' })).toBeNull();
  });
});
