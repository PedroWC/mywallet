import { CalendarioMes, type DiaCalendario } from '../../components/CalendarioMes';
import { Secao } from '../../components/Secao';
import { nomeDoMes } from '../../lib/formatadores';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import type { DiaDoMes } from './calendario';

const T = textos.mes;

function descricao(d: DiaDoMes, mes: string, ehHoje: boolean, formatarBRL: (c: number) => string): string {
  const data = `${d.dia} de ${mes}`;
  if (d.situacao === 'futuro') return data;
  const base = `${data}${ehHoje ? `, ${T.hoje}` : ''}: ${formatarBRL(d.total)}`;
  if (d.situacao === 'dentro') return `${base}, ${T.dentroDoLimite.toLowerCase()}`;
  if (d.situacao === 'acima') return `${base}, ${T.acimaDoLimite.toLowerCase()}`;
  if (d.situacao === 'sem-gasto') return `${base}, ${T.semGasto}`;
  return base;
}

/** RN-MES-08: calendário do mês com o limite diário de referência; adapta `diasDoCalendario`. */
export function CalendarioDoMes({
  competencia,
  dias,
  limite,
  diaDeHoje,
  linkDoDia,
}: {
  competencia: string;
  dias: DiaDoMes[];
  limite: number | null;
  /** Dia de hoje dentro do mês exibido; `null` fora do mês atual. */
  diaDeHoje: number | null;
  linkDoDia?: (dia: number) => string | null;
}) {
  const formatarBRL = useFormatarBRL();
  const [ano, mes] = competencia.split('-').map(Number) as [number, number];
  const nome = nomeDoMes(competencia);
  const adaptados: DiaCalendario[] = dias.map((d) => ({
    dia: d.dia,
    situacao: d.situacao,
    descricao: descricao(d, nome, d.dia === diaDeHoje, formatarBRL),
  }));
  return (
    <Secao
      id="titulo-calendario"
      titulo={T.calendario}
      {...(limite !== null ? { etiqueta: T.limitePorDia(formatarBRL(limite)) } : {})}
    >
      <CalendarioMes
        ano={ano}
        mes={mes}
        dias={adaptados}
        hoje={diaDeHoje}
        rotulo={T.calendario}
        {...(linkDoDia ? { linkDoDia } : {})}
      />
      {limite !== null && (
        <p aria-hidden="true" className="mt-3 flex gap-4 text-xs text-texto-2">
          <span className="flex items-center gap-1">
            <span className="size-1.5 rounded-full bg-ok-texto" />
            {T.dentroDoLimite}
          </span>
          <span className="flex items-center gap-1">
            <span className="font-mono font-bold text-alerta-texto">×</span>
            {T.acimaDoLimite}
          </span>
        </p>
      )}
    </Secao>
  );
}
