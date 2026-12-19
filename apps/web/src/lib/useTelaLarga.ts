import { useSyncExternalStore } from 'react';

/** Largura mínima (px) do layout de computador. Abaixo dela vale o do celular (ADR-17, RNF-16). */
export const PONTO_DE_QUEBRA_DESKTOP = 1024;

const CONSULTA = `(min-width: ${PONTO_DE_QUEBRA_DESKTOP}px)`;

function assinar(fn: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => {};
  const lista = window.matchMedia(CONSULTA);
  lista.addEventListener('change', fn);
  return () => lista.removeEventListener('change', fn);
}

/**
 * `true` a partir de 1024 px. Escolhe qual navegação existe no DOM (e não só qual aparece),
 * para não haver dois marcos "Navegação principal" para a tecnologia assistiva.
 */
export function useTelaLarga(): boolean {
  return useSyncExternalStore(
    assinar,
    () => typeof window.matchMedia === 'function' && window.matchMedia(CONSULTA).matches,
    () => false,
  );
}
