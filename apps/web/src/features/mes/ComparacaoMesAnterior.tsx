import { formatarBRL, type ResumoMesDto } from '@extrato/shared';
import { formatarCompetenciaPorExtenso } from '../../lib/formatadores';
import { textos } from '../../lib/textos';

const T = textos.mes;

/** Diferença com sinal em texto (nunca só cor); o sinal usa o menos tipográfico (U+2212). */
function diferenca(delta: number): { texto: string; icone: string } {
  if (delta === 0) return { texto: T.igual, icone: '=' };
  return delta > 0
    ? { texto: `+${formatarBRL(delta)}`, icone: '▲' }
    : { texto: `−${formatarBRL(-delta)}`, icone: '▼' };
}

const semLancamentos = (r: ResumoMesDto) =>
  r.receitas === 0 && r.despesas === 0 && r.aportes === 0 && r.porMeio.length === 0;

/** RF-MES-07: receitas, despesas e saldo contra o mês anterior. Sem o anterior (falha ou carregando), nada. */
export function ComparacaoMesAnterior({
  atual,
  anterior,
}: {
  atual: ResumoMesDto;
  anterior: ResumoMesDto | undefined;
}) {
  if (!anterior) return null;
  const mes = formatarCompetenciaPorExtenso(anterior.competencia);
  if (semLancamentos(anterior)) return <p className="text-sm">{T.semAnterior(mes)}</p>;
  const linhas = [
    { chave: 'receitas', rotulo: T.receitasRotulo, delta: atual.receitas - anterior.receitas },
    { chave: 'despesas', rotulo: T.despesasRotulo, delta: atual.despesas - anterior.despesas },
    { chave: 'saldo', rotulo: T.saldoRotulo, delta: atual.saldo - anterior.saldo },
  ];
  return (
    <section aria-label={T.emRelacaoA(mes)} className="flex flex-col gap-1 text-sm">
      <h2 className="font-medium">{T.emRelacaoA(mes)}</h2>
      <ul className="flex flex-col gap-1">
        {linhas.map((l) => {
          const d = diferenca(l.delta);
          return (
            <li key={l.chave} className="flex justify-between gap-3">
              <span>{l.rotulo}</span>
              <span className="tabular-nums">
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
