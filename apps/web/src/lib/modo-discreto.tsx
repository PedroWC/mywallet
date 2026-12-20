import { formatarBRL } from '@extrato/shared';
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from 'react';

/** Chave da escolha no aparelho. É preferência de tela, não dado financeiro nem credencial (ADR-09 só vale para tokens). */
export const CHAVE_MODO_DISCRETO = 'extrato.modo-discreto';
/** O que aparece no lugar do valor; nunca anuncia nem carrega o número. */
export const VALOR_OCULTO = 'R$ •••';

type Contexto = { oculto: boolean; alternar(): void };

const ModoDiscretoContexto = createContext<Contexto>({ oculto: false, alternar: () => {} });

function ler(): boolean {
  try {
    return window.localStorage.getItem(CHAVE_MODO_DISCRETO) === '1';
  } catch {
    return false;
  }
}

/** T2-O1 #4: um toque troca os valores por `R$ •••` em toda a interface; a escolha persiste no aparelho. */
export function ProvedorModoDiscreto({ children }: { children: ReactNode }) {
  const [oculto, setOculto] = useState(ler);
  const alternar = useCallback(() => {
    setOculto((atual) => {
      const novo = !atual;
      try {
        window.localStorage.setItem(CHAVE_MODO_DISCRETO, novo ? '1' : '0');
      } catch {
        // Sem armazenamento (modo privado): vale só nesta sessão.
      }
      return novo;
    });
  }, []);
  const valor = useMemo(() => ({ oculto, alternar }), [oculto, alternar]);
  return <ModoDiscretoContexto.Provider value={valor}>{children}</ModoDiscretoContexto.Provider>;
}

export function useModoDiscreto(): Contexto {
  return useContext(ModoDiscretoContexto);
}

/** `formatarBRL` que respeita o modo discreto. Usar em todo texto que mostra um valor na tela. */
export function useFormatarBRL(): (centavos: number) => string {
  const { oculto } = useModoDiscreto();
  return useCallback((centavos: number) => (oculto ? VALOR_OCULTO : formatarBRL(centavos)), [oculto]);
}
