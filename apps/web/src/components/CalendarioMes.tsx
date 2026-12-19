import { Link } from 'react-router-dom';

export interface DiaCalendario {
  dia: number;
  situacao: 'dentro' | 'acima' | 'gasto' | 'sem-gasto' | 'futuro';
  /** Texto para leitor de tela. */
  descricao: string;
}

const SEMANA = [
  { id: 'dom', letra: 'D' },
  { id: 'seg', letra: 'S' },
  { id: 'ter', letra: 'T' },
  { id: 'qua', letra: 'Q' },
  { id: 'qui', letra: 'Q' },
  { id: 'sex', letra: 'S' },
  { id: 'sab', letra: 'S' },
];

const CELULA = 'flex h-11 flex-col items-center justify-center rounded-lg';

const ESTILO: Record<DiaCalendario['situacao'], string> = {
  dentro: 'bg-ok-suave text-ok-texto',
  acima: 'bg-alerta-suave text-alerta-texto',
  gasto: 'bg-superficie',
  'sem-gasto': 'border border-linha',
  futuro: 'border border-linha text-texto-2',
};

function Marca({ situacao }: { situacao: DiaCalendario['situacao'] }) {
  if (situacao === 'dentro') {
    return <span aria-hidden="true" className="mt-1 h-1 w-1 rounded-full bg-ok-texto" />;
  }
  if (situacao === 'acima') {
    return (
      <span aria-hidden="true" className="font-mono text-[10px] font-bold leading-none">
        ×
      </span>
    );
  }
  return null;
}

/** Grade do mês (domingo a sábado). O dia de hoje recebe `aria-current="date"`. */
export function CalendarioMes({
  ano,
  mes,
  dias,
  hoje,
  rotulo,
  linkDoDia,
}: {
  ano: number;
  mes: number;
  dias: DiaCalendario[];
  hoje: number | null;
  rotulo: string;
  /** 9a F2: se devolver um endereço, o dia vira link (os lançamentos daquele dia). */
  linkDoDia?: (dia: number) => string | null;
}) {
  const conteudo = (d: DiaCalendario, ehHoje: boolean) => {
    const dentro = (
      <>
        <span className={`font-mono text-sm leading-none ${d.situacao === 'futuro' ? '' : 'font-bold'}`}>
          {d.dia}
        </span>
        {!ehHoje && <Marca situacao={d.situacao} />}
        <span className="sr-only">{d.descricao}</span>
      </>
    );
    const para = linkDoDia?.(d.dia) ?? null;
    return para === null ? (
      dentro
    ) : (
      <Link to={para} className="flex size-full flex-col items-center justify-center rounded-lg">
        {dentro}
      </Link>
    );
  };
  const vazios = new Date(Date.UTC(ano, mes - 1, 1)).getUTCDay();
  return (
    <div>
      <div aria-hidden="true" className="grid grid-cols-7 gap-1.5 text-center">
        {SEMANA.map((d) => (
          <span key={d.id} className="text-xs font-medium text-texto-2">
            {d.letra}
          </span>
        ))}
      </div>
      <ol aria-label={rotulo} className="mt-1.5 grid grid-cols-7 gap-1.5 text-center">
        {Array.from({ length: vazios }, (_, i) => `vazio-${i}`).map((chave) => (
          <li key={chave} aria-hidden="true" />
        ))}
        {dias.map((d) => {
          const ehHoje = d.dia === hoje;
          return (
            <li
              key={d.dia}
              {...(ehHoje ? { 'aria-current': 'date' as const } : {})}
              className={`${CELULA} ${ehHoje ? 'border-2 border-destaque text-texto' : ESTILO[d.situacao]}`}
            >
              {conteudo(d, ehHoje)}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
