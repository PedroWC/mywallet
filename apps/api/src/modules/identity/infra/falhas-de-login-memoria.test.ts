import { describe, expect, test } from 'bun:test';
import { FalhasDeLoginEmMemoria } from './falhas-de-login-memoria';

const t0 = new Date('2026-12-07T12:00:00Z');
const depois = (s: number) => new Date(t0.getTime() + s * 1000);

describe('FalhasDeLoginEmMemoria (RN-USR-14)', () => {
  test('T2-O1 CA-07: o atraso cresce com as falhas seguidas e zera com o login correto', async () => {
    const f = new FalhasDeLoginEmMemoria();
    for (let i = 0; i < 3; i++) await f.registrarFalha('a|1', t0);
    expect(await f.segundosRestantes('a|1', t0)).toBe(0);
    await f.registrarFalha('a|1', t0);
    expect(await f.segundosRestantes('a|1', t0)).toBe(1);
    await f.registrarFalha('a|1', depois(1));
    expect(await f.segundosRestantes('a|1', depois(1))).toBe(2);
    expect(await f.segundosRestantes('a|1', depois(3))).toBe(0);
    await f.zerar('a|1');
    await f.registrarFalha('a|1', depois(3));
    expect(await f.segundosRestantes('a|1', depois(3))).toBe(0);
  });

  test('CA-05: o contador é do par; outro IP ou outro e-mail não herda o atraso', async () => {
    const f = new FalhasDeLoginEmMemoria();
    for (let i = 0; i < 6; i++) await f.registrarFalha('a|1', t0);
    expect(await f.segundosRestantes('a|1', t0)).toBeGreaterThan(0);
    expect(await f.segundosRestantes('a|2', t0)).toBe(0);
    expect(await f.segundosRestantes('b|1', t0)).toBe(0);
  });

  test('sem falha por 1 h o contador recomeça', async () => {
    const f = new FalhasDeLoginEmMemoria();
    for (let i = 0; i < 6; i++) await f.registrarFalha('a|1', t0);
    await f.registrarFalha('a|1', depois(3601));
    expect(await f.segundosRestantes('a|1', depois(3601))).toBe(0);
  });

  test('teto de chaves despeja a mais antiga', async () => {
    const f = new FalhasDeLoginEmMemoria(2);
    for (const k of ['a', 'b', 'c']) for (let i = 0; i < 5; i++) await f.registrarFalha(k, t0);
    expect(await f.segundosRestantes('a', t0)).toBe(0);
    expect(await f.segundosRestantes('c', t0)).toBeGreaterThan(0);
  });
});
