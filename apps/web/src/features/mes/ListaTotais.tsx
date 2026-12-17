import { Link } from 'react-router-dom';
import { BarraProporcao } from '../../components/BarraProporcao';
import { Icone, type NomeIcone } from '../../components/Icone';
import { Valor } from '../../components/Valor';

export interface LinhaTotal {
  chave: string;
  rotulo: string;
  total: number;
  icone: NomeIcone;
  /** Ausente = linha sem link. */
  para?: string;
}

const LINHA = 'flex min-h-[60px] items-center gap-3 py-2';

/** Linhas de totais com ícone; com `comBarra`, cada linha ganha a barra proporcional ao maior total. */
export function ListaTotais({ linhas, comBarra = false }: { linhas: LinhaTotal[]; comBarra?: boolean }) {
  if (linhas.length === 0) return null;
  const maior = Math.max(...linhas.map((l) => Math.abs(l.total)), 1);
  return (
    <ul className="flex flex-col">
      {linhas.map((l, i) => {
        const conteudo = (
          <>
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-superficie text-texto-2">
              <Icone nome={l.icone} className="size-[18px]" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="font-medium">{l.rotulo}</span>
              {comBarra && (
                <BarraProporcao partes={[{ valor: Math.abs(l.total), tom: 'marca' }]} total={maior} />
              )}
            </span>
            <Valor centavos={l.total} />
            {l.para && <Icone nome="chevron" className="size-4 text-texto-2" />}
          </>
        );
        const borda = i < linhas.length - 1 ? 'border-b border-linha' : '';
        return (
          <li key={l.chave} className={borda}>
            {l.para ? (
              <Link to={l.para} className={LINHA}>
                {conteudo}
              </Link>
            ) : (
              <div className={LINHA}>{conteudo}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
