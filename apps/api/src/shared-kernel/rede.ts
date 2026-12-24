const BASE_HEXADECIMAL = 16;

/**
 * Endereço que serve de chave para limites: o IPv4 inteiro ou o bloco /64 do IPv6, que é o que um provedor entrega
 * a cada cliente. IPv4 mapeado (`::ffff:a.b.c.d`) vale pelo IPv4. O que não for um endereço volta como veio.
 */
export function redeDoIp(ip: string): string {
  // O filtro vem antes da URL: zona, `]`, `/` e `@` mudariam o host que ela lê.
  if (!ip.includes(':') || !/^[0-9a-f:.]+$/i.test(ip)) return ip;
  const grupos = gruposDoIpv6(ip);
  if (!grupos) return ip;
  const mapeado = grupos.slice(0, 5).every((g) => g === '0') && grupos[5] === 'ffff';
  if (mapeado) {
    return grupos
      .slice(6)
      .map((g) => Number.parseInt(g, BASE_HEXADECIMAL))
      .flatMap((n) => [n >> 8, n & 0xff])
      .join('.');
  }
  return `${grupos.slice(0, 4).join(':')}::/64`;
}

/** Os 8 grupos, sem zeros à esquerda e em minúsculas; `null` se não for IPv6. */
function gruposDoIpv6(ip: string): string[] | null {
  const url = URL.parse(`http://[${ip}]/`);
  if (!url) return null;
  const [antes = '', depois] = url.hostname.slice(1, -1).split('::');
  const inicio = antes ? antes.split(':') : [];
  const fim = depois ? depois.split(':') : [];
  return [...inicio, ...Array<string>(8 - inicio.length - fim.length).fill('0'), ...fim];
}
