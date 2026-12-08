import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { textos } from '../lib/textos';
import { Aviso } from './Aviso';
import { BOTAO_PRIMARIO } from './classes';

function estaVazio(dados: unknown): boolean {
  if (Array.isArray(dados)) return dados.length === 0;
  if (dados && typeof dados === 'object' && 'itens' in dados && Array.isArray(dados.itens)) {
    return dados.itens.length === 0;
  }
  return false;
}

export interface EstadoConsultaProps {
  consulta: Pick<UseQueryResult<unknown>, 'isPending' | 'isError' | 'data' | 'refetch'>;
  vazio: { mensagem: string; acao?: ReactNode };
  children: ReactNode;
}

/** Carregando (esqueleto), erro (com nova tentativa), vazio e, por fim, o conteúdo. */
export function EstadoConsulta({ consulta, vazio, children }: EstadoConsultaProps) {
  if (consulta.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-2">
        <span className="sr-only">{textos.estado.carregando}</span>
        <div aria-hidden="true" className="h-12 animate-pulse rounded-md bg-slate-200 dark:bg-slate-800" />
        <div aria-hidden="true" className="h-12 animate-pulse rounded-md bg-slate-200 dark:bg-slate-800" />
      </div>
    );
  }
  if (consulta.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Aviso tom="erro">{textos.estado.erro}</Aviso>
        <button type="button" className={BOTAO_PRIMARIO} onClick={() => void consulta.refetch()}>
          {textos.estado.tentarDeNovo}
        </button>
      </div>
    );
  }
  if (estaVazio(consulta.data)) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p>{vazio.mensagem}</p>
        {vazio.acao}
      </div>
    );
  }
  return <>{children}</>;
}
