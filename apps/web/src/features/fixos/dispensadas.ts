import { useCallback, useState } from 'react';
import { useSessao } from '../auth/ProvedorSessao';

/** Chave só no aparelho (sem servidor, sem migração), por usuário: aparelho compartilhado não mistura dispensas. */
export const CHAVE_DISPENSADAS = 'extrato.sugestoes-fixo-dispensadas';
export const chaveDoUsuario = (usuarioId: string | undefined) =>
  `${CHAVE_DISPENSADAS}.${usuarioId ?? 'anonimo'}`;

function ler(chave: string): string[] {
  try {
    const bruto = window.localStorage.getItem(chave);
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
  const sessao = useSessao();
  const chave = chaveDoUsuario(sessao.status === 'autenticado' ? sessao.usuario.id : undefined);
  const [ids, setIds] = useState<string[]>(() => ler(chave));
  const dispensar = useCallback(
    (id: string) => {
      setIds((atual) => {
        const novo = atual.includes(id) ? atual : [...atual, id];
        try {
          window.localStorage.setItem(chave, JSON.stringify(novo));
        } catch {
          // Sem armazenamento (modo privado): a dispensa vale só até recarregar.
        }
        return novo;
      });
    },
    [chave],
  );
  return { dispensadas: ids, dispensar };
}
