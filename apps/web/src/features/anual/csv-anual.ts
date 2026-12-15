import { BOM_UTF8, type MesRelatorioDto, paraCsv, type RelatorioAnualDto } from '@extrato/shared';
import { textos } from '../../lib/textos';

const C = textos.anual.colunas;

export const nomeArquivoAnual = (ano: number) => `relatorio-anual-${ano}.csv`;

const mmAaaa = (competencia: string) => {
  const [a, m] = competencia.split('-');
  return `${m}/${a}`;
};

/** HU-26 #2: CSV do período (`;`, CRLF, BOM), valores em reais com vírgula. */
export function montarCsvAnual(r: RelatorioAnualDto): string {
  const valores = (m: Omit<MesRelatorioDto, 'competencia'>) => [
    m.receitas,
    m.despesas,
    m.aportes,
    m.retiradasReserva,
    m.saldo,
    m.metaReserva,
  ];
  return (
    BOM_UTF8 +
    paraCsv([
      [C.mes, C.receitas, C.despesas, C.aportes, C.retiradas, C.saldo, C.meta],
      ...r.meses.map((m) => [mmAaaa(m.competencia), ...valores(m)]),
      [textos.anual.total, ...valores(r.totais)],
    ])
  );
}
