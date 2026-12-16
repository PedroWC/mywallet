import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { textos } from '../lib/textos';
import { Aviso } from './Aviso';
import { BOTAO_SECUNDARIO } from './classes';
import { Icone } from './Icone';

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
      <div aria-busy="true" className="flex flex-col gap-3">
        <span role="status" className="sr-only">
          {textos.estado.carregando}
        </span>
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            aria-hidden="true"
            className="h-16 rounded-xl bg-slate-200 motion-safe:animate-pulse dark:bg-slate-800"
          />
        ))}
      </div>
    );
  }
  if (consulta.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Aviso tom="erro">{textos.estado.erro}</Aviso>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={() => void consulta.refetch()}>
          {textos.estado.tentarDeNovo}
        </button>
      </div>
    );
  }
  if (estaVazio(consulta.data)) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-400 p-8 text-center dark:border-slate-600">
        <span className="flex size-12 items-center justify-center rounded-full bg-marca-50 text-marca-700 dark:bg-slate-800 dark:text-marca-300">
          <Icone nome="vazio" className="size-6" />
        </span>
        <p className="text-slate-700 dark:text-slate-300">{vazio.mensagem}</p>
        {vazio.acao}
      </div>
    );
  }
  return <>{children}</>;
}
