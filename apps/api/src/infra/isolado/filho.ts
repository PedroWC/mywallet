/** Lado de dentro da leitura isolada: cada programa lê a entrada uma vez, responde uma vez e termina. */

export interface EntradaIsolada {
  dados: unknown;
  bytes: Uint8Array;
}

const TAMANHO_DO_PREFIXO = 4;

/** Entrada: tamanho do cabeçalho (u32), cabeçalho em JSON e os bytes do arquivo. */
export async function lerEntrada(): Promise<EntradaIsolada> {
  if (process.platform === 'linux') {
    // Se faltar memória no servidor, é este processo que o sistema encerra, e não a API nem o banco.
    await Bun.write('/proc/self/oom_score_adj', '1000').catch(() => undefined);
  }
  const tudo = new Uint8Array(await Bun.stdin.arrayBuffer());
  const fim = TAMANHO_DO_PREFIXO + new DataView(tudo.buffer).getUint32(0, true);
  const dados: unknown = JSON.parse(new TextDecoder().decode(tudo.subarray(TAMANHO_DO_PREFIXO, fim)));
  return { dados, bytes: tudo.slice(fim) };
}

export function montarEntrada(dados: unknown, bytes: Uint8Array): Uint8Array {
  const cabecalho = new TextEncoder().encode(JSON.stringify(dados ?? null));
  const tudo = new Uint8Array(TAMANHO_DO_PREFIXO + cabecalho.length + bytes.length);
  new DataView(tudo.buffer).setUint32(0, cabecalho.length, true);
  tudo.set(cabecalho, TAMANHO_DO_PREFIXO);
  tudo.set(bytes, TAMANHO_DO_PREFIXO + cabecalho.length);
  return tudo;
}

export async function responder(saida: unknown): Promise<void> {
  await Bun.write(Bun.stdout, JSON.stringify(saida));
}
