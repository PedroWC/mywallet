import { GlobalRegistrator } from '@happy-dom/global-registrator';

// Viewport do celular (390x844, como no e2e): o padrão do happy-dom (1024) cairia no layout de computador.
GlobalRegistrator.register({ width: 390, height: 844 });

// Importado depois do registro do DOM; o bun não registra o cleanup automático do testing-library.
const { afterEach } = await import('bun:test');
const { cleanup } = await import('@testing-library/react');
afterEach(() => cleanup());
