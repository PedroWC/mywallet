import { formatarBRL, type GrupoOrcamentoAvaliadoDto, type OrcamentoDto } from '@extrato/shared';
import { textos } from '../../lib/textos';

const T = textos.orcamento;

const COR_BARRA = {
  NEUTRO: 'bg-blue-700',
  ATENCAO: 'bg-amber-700',
  EXCEDIDO: 'bg-red-700',
} as const;

function Grupo({ g }: { g: GrupoOrcamentoAvaliadoDto }) {
  const rotulo = T.grupos[g.grupo];
  const uso = g.uso ?? 0;
  const situacao = g.situacao === 'ATENCAO' ? T.atencao : g.situacao === 'EXCEDIDO' ? T.excedido : null;
  return (
    <li className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium">{rotulo}</span>
        <span className="tabular-nums">{g.uso === null ? '' : `${g.uso}%`}</span>
      </div>
      {g.uso !== null && (
        <meter aria-label={T.usoDoLimite(rotulo, uso)} value={uso} min={0} max={100} className="sr-only" />
      )}
      <div aria-hidden="true" className="h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
        <div className={`h-full ${COR_BARRA[g.situacao]}`} style={{ width: `${Math.min(uso, 100)}%` }} />
      </div>
      <div className="flex items-baseline justify-between gap-2 text-sm text-slate-700 dark:text-slate-300">
        <span className="tabular-nums">
          {T.consumoDeLimite(formatarBRL(g.consumo), formatarBRL(g.limite))}
        </span>
        {situacao && (
          <span className="font-medium">
            <span aria-hidden="true">⚠ </span>
            {situacao}
          </span>
        )}
      </div>
    </li>
  );
}

/** HU-17: consumo por grupo do 50/30/20; a situação sempre em texto, além da cor. */
export function BarrasOrcamento({ orcamento }: { orcamento: OrcamentoDto }) {
  return (
    <section aria-labelledby="titulo-503020" className="flex flex-col gap-3">
      <h2 id="titulo-503020" className="text-lg font-semibold">
        {T.titulo}
      </h2>
      <ul className="flex flex-col gap-3">
        {orcamento.grupos.map((g) => (
          <Grupo key={g.grupo} g={g} />
        ))}
      </ul>
      <p className="text-sm">{`${T.naoClassificado} ${formatarBRL(orcamento.naoClassificado)}`}</p>
    </section>
  );
}
