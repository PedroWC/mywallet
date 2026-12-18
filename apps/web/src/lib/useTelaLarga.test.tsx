import { afterEach, describe, expect, test } from 'bun:test';
import { act, renderHook } from '@testing-library/react';
import { PONTO_DE_QUEBRA_DESKTOP, useTelaLarga } from './useTelaLarga';

// 9a / F1: ponto de quebra de 1024 px (ADR-17, Q-2).
const original = window.matchMedia;

function falsoMatchMedia(largura: number) {
  const ouvintes = new Set<() => void>();
  const estado = { largura };
  window.matchMedia = ((consulta: string) => ({
    get matches() {
      return estado.largura >= Number(/min-width:\s*(\d+)px/.exec(consulta)?.[1]);
    },
    media: consulta,
    addEventListener: (_: string, fn: () => void) => ouvintes.add(fn),
    removeEventListener: (_: string, fn: () => void) => ouvintes.delete(fn),
  })) as unknown as typeof window.matchMedia;
  return {
    redimensionar(l: number) {
      estado.largura = l;
      for (const fn of ouvintes) fn();
    },
  };
}

afterEach(() => {
  window.matchMedia = original;
});

describe('useTelaLarga', () => {
  test('o ponto de quebra é 1024 px', () => {
    expect(PONTO_DE_QUEBRA_DESKTOP).toBe(1024);
  });

  test('CA-02: em 390 px é falso', () => {
    falsoMatchMedia(390);
    expect(renderHook(() => useTelaLarga()).result.current).toBe(false);
  });

  test('CA-01: em 1280 px é verdadeiro', () => {
    falsoMatchMedia(1280);
    expect(renderHook(() => useTelaLarga()).result.current).toBe(true);
  });

  test('acompanha o redimensionamento', () => {
    const tela = falsoMatchMedia(1280);
    const { result } = renderHook(() => useTelaLarga());
    act(() => tela.redimensionar(1023));
    expect(result.current).toBe(false);
    act(() => tela.redimensionar(1024));
    expect(result.current).toBe(true);
  });

  test('sem matchMedia (ambiente antigo) cai no layout do celular', () => {
    // @ts-expect-error simula navegador sem a API
    window.matchMedia = undefined;
    expect(renderHook(() => useTelaLarga()).result.current).toBe(false);
  });
});
