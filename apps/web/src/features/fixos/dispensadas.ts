import { useCallback, useState } from 'react';

/** Chave só no aparelho (sem servidor, sem migração): ids de sugestões e avisos já dispensados. */
export const CHAVE_DISPENSADAS = 'extrato.sugestoes-fixo-dispensadas';

function ler(): string[] {
  try {
    const bruto = window.localStorage.getItem(CHAVE_DISPENSADAS);
    const dado: unknown = bruto === null ? [] : JSON.parse(bruto);
    return Array.isArray(dado) ? dado.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

export const idDaSugestao = (estabelecimento: string) => `sugestao:${estabelecimento.trim().toLowerCase()}`;
/** Inclui o valor: um novo aumento do mesmo fixo avisa de novo. */
export const idDoAumento = (recorrenciaId: number, valorAtual: number) =>
  `aumento:${recorrenciaId}:${valorAtual}`;

export function useDispensadas() {
  const [ids, setIds] = useState<string[]>(ler);
  const dispensar = useCallback((id: string) => {
    setIds((atual) => {
      const novo = atual.includes(id) ? atual : [...atual, id];
      try {
        window.localStorage.setItem(CHAVE_DISPENSADAS, JSON.stringify(novo));
      } catch {
        // Sem armazenamento (modo privado): a dispensa vale só até recarregar.
      }
      return novo;
    });
  }, []);
  return { dispensadas: ids, dispensar };
}
