import { useSyncExternalStore } from 'react';

function assinar(fn: () => void): () => void {
  window.addEventListener('online', fn);
  window.addEventListener('offline', fn);
  return () => {
    window.removeEventListener('online', fn);
    window.removeEventListener('offline', fn);
  };
}

/** `false` só quando o navegador sabe que está sem rede; `onLine` verdadeiro não garante internet. */
export function useOnline(): boolean {
  return useSyncExternalStore(
    assinar,
    () => navigator.onLine !== false,
    () => true,
  );
}
