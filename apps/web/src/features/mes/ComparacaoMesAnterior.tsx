import type { ResumoMesDto } from '@extrato/shared';
import { formatarCompetenciaPorExtenso, nomeDoMes } from '../../lib/formatadores';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import { mesVazio } from './mes-vazio';

const T = textos.mes;

/** Diferença com sinal em texto (nunca só cor); o sinal usa o menos tipográfico (U+2212). */
function diferenca(delta: number, formatarBRL: (c: number) => string): { texto: string; icone: string } {
  if (delta === 0) return { texto: T.igual, icone: '=' };
  return delta > 0
    ? { texto: `+${formatarBRL(delta)}`, icone: '▲' }
    : { texto: `−${formatarBRL(-delta)}`, icone: '▼' };
}

/** RF-MES-07: despesas em destaque; receitas e saldo em linha menor. Sem o anterior (falha ou carregando), nada. */
export function ComparacaoMesAnterior({
  atual,
  anterior,
}: {
  atual: ResumoMesDto;
  anterior: ResumoMesDto | undefined;
}) {
  const formatarBRL = useFormatarBRL();
  if (!anterior) return null;
  const mes = formatarCompetenciaPorExtenso(anterior.competencia);
  if (mesVazio(anterior)) return <p className="text-sm text-texto-2">{T.semAnterior(mes)}</p>;
  const linhas = [
    { chave: 'receitas', rotulo: T.receitasRotulo, delta: atual.receitas - anterior.receitas },
    { chave: 'saldo', rotulo: T.saldoRotulo, delta: atual.saldo - anterior.saldo },
  ];
  const deltaDespesas = atual.despesas - anterior.despesas;
  return (
    <section
      aria-label={T.emRelacaoA(mes)}
      className="flex flex-col gap-1 rounded-2xl border border-linha p-4"
    >
      <p className="text-sm text-texto-2">{T.vsMes(nomeDoMes(anterior.competencia))}</p>
      {deltaDespesas === 0 ? (
        <p className="text-base font-bold">{`${T.despesasRotulo} ${T.igual}`}</p>
      ) : (
        <p className={`text-base font-bold ${deltaDespesas < 0 ? 'text-ok-texto' : 'text-alerta-texto'}`}>
          <span aria-hidden="true">{deltaDespesas < 0 ? '▼' : '▲'} </span>
          {deltaDespesas < 0
            ? T.despesasMenores(formatarBRL(-deltaDespesas))
            : T.despesasMaiores(formatarBRL(deltaDespesas))}
        </p>
      )}
      <ul className="mt-1 flex flex-col gap-1 text-sm text-texto-2">
        {linhas.map((l) => {
          const d = diferenca(l.delta, formatarBRL);
          return (
            <li key={l.chave} className="flex flex-wrap justify-between gap-x-3">
              <span>{l.rotulo}</span>
              <span className="whitespace-nowrap font-mono tabular-nums">
                <span aria-hidden="true">{d.icone} </span>
                {d.texto}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
