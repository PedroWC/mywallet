import type { GrupoOrcamentoAvaliadoDto, OrcamentoDto } from '@extrato/shared';
import { BarraProporcao } from '../../components/BarraProporcao';
import { Icone } from '../../components/Icone';
import { Secao } from '../../components/Secao';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';

const T = textos.orcamento;

function Grupo({ g }: { g: GrupoOrcamentoAvaliadoDto }) {
  const formatarBRL = useFormatarBRL();
  const rotulo = T.grupos[g.grupo];
  const uso = g.uso ?? 0;
  const situacao = g.situacao === 'ATENCAO' ? T.atencao : g.situacao === 'EXCEDIDO' ? T.excedido : null;
  const tom = g.situacao === 'NEUTRO' ? 'ok' : 'alerta';
  return (
    <li className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-semibold">{rotulo}</span>
        <span
          className={`flex items-center gap-1 text-sm font-semibold ${tom === 'ok' ? 'text-ok-texto' : 'text-alerta-texto'}`}
        >
          {g.uso !== null && <span className="font-mono tabular-nums">{`${g.uso}%`}</span>}
          {situacao && (
            <>
              {' · '}
              <Icone nome="alerta" className="size-3.5" />
              {situacao}
            </>
          )}
        </span>
      </div>
      {g.uso !== null && (
        <meter aria-label={T.usoDoLimite(rotulo, uso)} value={uso} min={0} max={100} className="sr-only" />
      )}
      <p className="font-mono text-sm tabular-nums">
        {T.consumoDeLimite(formatarBRL(g.consumo), formatarBRL(g.limite))}
      </p>
      <BarraProporcao className="mt-1" total={100} partes={[{ valor: Math.min(uso, 100), tom }]} />
    </li>
  );
}

/** HU-17: consumo por grupo do 50/30/20; a situação sempre em texto, além da cor. */
export function BarrasOrcamento({ orcamento }: { orcamento: OrcamentoDto }) {
  const formatarBRL = useFormatarBRL();
  return (
    <Secao id="titulo-503020" titulo={T.titulo} etiqueta={textos.mes.opcional}>
      <ul className="flex flex-col gap-5">
        {orcamento.grupos.map((g) => (
          <Grupo key={g.grupo} g={g} />
        ))}
      </ul>
      <p className="mt-4 text-sm text-texto-2">{`${T.naoClassificado} ${formatarBRL(orcamento.naoClassificado)}`}</p>
    </Secao>
  );
}
