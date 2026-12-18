import { createContext, useContext } from 'react';
import type { ArmazemFila } from './tipos';

export interface ArmazemLocal {
  armazem: ArmazemFila;
  usuarioId: number;
}

/** Fornecido pelo `ProvedorFilaOffline` só com sessão autenticada; `null` = sem cópia local. */
export const ContextoArmazemLocal = createContext<ArmazemLocal | null>(null);

export const useArmazemLocal = (): ArmazemLocal | null => useContext(ContextoArmazemLocal);
