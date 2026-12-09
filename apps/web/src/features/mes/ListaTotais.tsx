import { formatarBRL } from '@extrato/shared';
import { Link } from 'react-router-dom';

export interface LinhaTotal {
  chave: string;
  rotulo: string;
  total: number;
  /** Ausente = linha sem link. */
  para?: string;
}

/** Bloco de totais; cada linha com `para` é um link para a lista filtrada. */
export function ListaTotais({ titulo, linhas }: { titulo: string; linhas: LinhaTotal[] }) {
  if (linhas.length === 0) return null;
  return (
    <section className="flex flex-col gap-1">
      <h2 className="text-base font-semibold">{titulo}</h2>
      <ul className="divide-y divide-slate-300 dark:divide-slate-700">
        {linhas.map((l) => {
          const conteudo = (
            <>
              <span>{l.rotulo}</span> <span className="tabular-nums">{formatarBRL(l.total)}</span>
            </>
          );
          const classe = 'flex min-h-11 items-center justify-between gap-3 py-2';
          return (
            <li key={l.chave}>
              {l.para ? (
                <Link
                  to={l.para}
                  className={`${classe} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700`}
                >
                  {conteudo}
                </Link>
              ) : (
                <div className={classe}>{conteudo}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
