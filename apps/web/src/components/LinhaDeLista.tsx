import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icone, type NomeIcone } from './Icone';

/** Grupo de linhas em uma superfície só (padrão do Mais). Com `titulo`, ganha um cabeçalho de seção. */
export function GrupoDeLista({ titulo, children }: { titulo?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      {titulo && <h2 className="px-1 text-sm font-semibold text-texto-2">{titulo}</h2>}
      <ul aria-label={titulo} className="overflow-hidden rounded-2xl bg-superficie">
        {children}
      </ul>
    </section>
  );
}

interface Props {
  titulo: string;
  subtitulo?: string | undefined;
  icone?: NomeIcone;
  /** Sem ícone: a inicial do nome num círculo (responsáveis). */
  inicial?: string;
  /** Conteúdo à direita (valor, situação). */
  direita?: ReactNode;
  /** Botão: abre uma folha ou executa uma ação. */
  onClick?(): void;
  /** Link: navega para outra rota. Use um dos dois, não os dois. */
  para?: string;
  /** Conteúdo decorativo logo abaixo do subtítulo (uma barra de progresso, por exemplo). */
  extra?: ReactNode;
  /** Mostra o título e o subtítulo inteiros, em mais de uma linha, em vez de cortar. */
  subtituloInteiro?: boolean;
  /** Só para o leitor de tela, antes do título, quando o texto visível não basta ("Ações de"). */
  prefixoAcessivel?: string;
}

const CLASSE =
  'flex min-h-[3.25rem] w-full items-center gap-3 px-4 py-2 text-left hover:bg-fundo focus-visible:outline-2 focus-visible:-outline-offset-2';

/** Linha de 52 px ou mais, toda clicável, com chevron quando leva a algum lugar. */
export function LinhaDeLista({
  titulo,
  subtitulo,
  icone,
  inicial,
  direita,
  onClick,
  para,
  extra,
  subtituloInteiro,
  prefixoAcessivel,
}: Props) {
  const conteudo = (
    <>
      {!icone && inicial && (
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-fundo font-semibold text-texto-2"
        >
          {inicial}
        </span>
      )}
      {icone && (
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-fundo text-texto-2">
          <Icone nome={icone} className="size-5" />
        </span>
      )}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className={`${subtituloInteiro ? 'break-words' : 'truncate'} font-medium`}>
          {prefixoAcessivel && <span className="sr-only">{prefixoAcessivel} </span>}
          {titulo}
        </span>
        {subtitulo && (
          <span className={`${subtituloInteiro ? '' : 'truncate '}text-sm text-texto-2`}>{subtitulo}</span>
        )}
        {extra}
      </span>
      {direita !== undefined && <span className="shrink-0 text-sm text-texto-2">{direita}</span>}
      {(onClick || para) && <Icone nome="chevron" className="size-4 shrink-0 text-texto-2" />}
    </>
  );
  return (
    <li className="border-t border-linha first:border-t-0">
      {para ? (
        <Link to={para} className={CLASSE}>
          {conteudo}
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={CLASSE}>
          {conteudo}
        </button>
      ) : (
        <div className={CLASSE.replace('hover:bg-fundo ', '')}>{conteudo}</div>
      )}
    </li>
  );
}
