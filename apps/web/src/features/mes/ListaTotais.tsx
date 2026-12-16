import { formatarBRL } from '@extrato/shared';
import { Link } from 'react-router-dom';
import { CARTAO } from '../../components/classes';
import { Icone } from '../../components/Icone';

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
  const maior = Math.max(...linhas.map((l) => Math.abs(l.total)), 1);
  return (
    <section className={`${CARTAO} flex flex-col gap-1 p-4`}>
      <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
        {titulo}
      </h2>
      <ul className="divide-y divide-slate-200 dark:divide-slate-800">
        {linhas.map((l) => {
          const conteudo = (
            <>
              <span className="flex min-w-0 flex-1 flex-col gap-1">
                <span>{l.rotulo}</span>
                <span
                  aria-hidden="true"
                  className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                >
                  <span
                    className="block h-full rounded-full bg-marca-600 dark:bg-marca-400"
                    style={{ width: `${Math.max(2, Math.round((Math.abs(l.total) / maior) * 100))}%` }}
                  />
                </span>
              </span>
              <span className="font-medium tabular-nums">{formatarBRL(l.total)}</span>
              {l.para && <Icone nome="chevron" className="size-4 text-slate-500" />}
            </>
          );
          const classe = 'flex min-h-12 items-center justify-between gap-3 py-2';
          return (
            <li key={l.chave}>
              {l.para ? (
                <Link
                  to={l.para}
                  className={`${classe} rounded-md focus-visible:outline-2 focus-visible:outline-offset-2`}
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
