import { CODIGOS } from '@extrato/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ErroApi } from '../lib/api';
import { codigoDoErro } from '../lib/erros';
import { textos } from '../lib/textos';
import { AcessoNegado } from './AcessoNegado';
import { Aviso } from './Aviso';
import { BOTAO_SECUNDARIO, LINK } from './classes';
import { Icone } from './Icone';

function estaVazio(dados: unknown): boolean {
  if (Array.isArray(dados)) return dados.length === 0;
  if (dados && typeof dados === 'object' && 'itens' in dados && Array.isArray(dados.itens)) {
    return dados.itens.length === 0;
  }
  return false;
}

/**
 * Texto da tela de falha: o genérico, mais o código do erro 5xx. Mensagens de negócio de 4xx não
 * entram aqui; esta tela só aparece quando a consulta falhou e não há nada a mostrar.
 */
function textoDoErro(erro: unknown): string {
  const codigo = codigoDoErro(erro);
  return codigo ? `${textos.estado.erro} ${codigo}` : textos.estado.erro;
}

export interface EstadoConsultaProps {
  /** `error` é opcional: quem monta o objeto à mão não precisa informá-lo (a tela mostra só o texto genérico). */
  consulta: Pick<UseQueryResult<unknown>, 'isPending' | 'isError' | 'data' | 'refetch'> & { error?: unknown };
  vazio: { mensagem: string; acao?: ReactNode };
  /** Substitui os retângulos padrão enquanto carrega. */
  esqueleto?: ReactNode;
  children: ReactNode;
}

/** Carregando (esqueleto), erro (com nova tentativa), vazio e, por fim, o conteúdo. */
export function EstadoConsulta({ consulta, vazio, esqueleto, children }: EstadoConsultaProps) {
  if (consulta.isPending) {
    return (
      <div aria-busy="true" className="flex flex-col gap-3">
        <span role="status" className="sr-only">
          {textos.estado.carregando}
        </span>
        {esqueleto ??
          [0, 1, 2].map((i) => (
            <div
              key={i}
              aria-hidden="true"
              className="h-16 rounded-xl bg-superficie motion-safe:animate-pulse"
            />
          ))}
      </div>
    );
  }
  // RN-FUN-01: não é falha; tentar de novo não muda nada.
  if (consulta.error instanceof ErroApi && consulta.error.code === CODIGOS.FUNCIONALIDADE_NAO_INCLUIDA) {
    return (
      <div className="flex flex-col items-start gap-1">
        <Aviso tom="info">{consulta.error.detail}</Aviso>
        <Link to="/mais/plano" className={LINK}>
          {textos.plano.verMeuPlano}
        </Link>
      </div>
    );
  }
  // RN-PAP-05: o papel mudou com a tela aberta; tentar de novo não muda nada.
  if (consulta.error instanceof ErroApi && consulta.error.code === CODIGOS.ACESSO_NEGADO)
    return <AcessoNegado />;
  if (consulta.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Aviso tom="erro">{textoDoErro(consulta.error)}</Aviso>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={() => void consulta.refetch()}>
          {textos.estado.tentarDeNovo}
        </button>
      </div>
    );
  }
  if (estaVazio(consulta.data)) {
    return (
      <div className="flex flex-col items-center gap-3 p-8 text-center">
        <span className="flex size-12 items-center justify-center rounded-full bg-superficie text-texto-2">
          <Icone nome="vazio" className="size-6" />
        </span>
        <p className="text-texto-2">{vazio.mensagem}</p>
        {vazio.acao}
      </div>
    );
  }
  return <>{children}</>;
}
