// Preload do `bun test` na raiz: registra o DOM (happy-dom) para os testes da web
// sem trocar as APIs nativas de HTTP, que os testes da API usam (cookies, Headers).
const nativos = {
  Headers: globalThis.Headers,
  Response: globalThis.Response,
};

await import('./setup');

for (const [nome, valor] of Object.entries(nativos)) {
  Object.defineProperty(globalThis, nome, { value: valor, writable: true, configurable: true });
}

export {};
