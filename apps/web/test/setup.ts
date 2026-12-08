import { GlobalRegistrator } from '@happy-dom/global-registrator';

GlobalRegistrator.register();

// Importado depois do registro do DOM; o bun não registra o cleanup automático do testing-library.
const { afterEach } = await import('bun:test');
const { cleanup } = await import('@testing-library/react');
afterEach(() => cleanup());
