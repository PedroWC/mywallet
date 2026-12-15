export type Fetcher = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

/**
 * Lê e descarta o corpo de uma resposta que não será usada (ex.: 401 do refresh). Com
 * `Cache-Control: no-store` o navegador só termina a requisição quando alguém consome o corpo;
 * sem isso a conexão fica presa e a página nunca fica ociosa na rede.
 */
export async function descartarCorpo(r: Response): Promise<void> {
  try {
    await r.arrayBuffer();
  } catch {
    // corpo já consumido ou conexão perdida: nada a liberar
  }
}
