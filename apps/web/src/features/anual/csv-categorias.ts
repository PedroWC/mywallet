import { BOM_UTF8, type CategoriasAnuaisDto, paraCsv } from '@extrato/shared';
import { textos } from '../../lib/textos';

const T = textos.anual.categorias;
const MESES = Array.from({ length: 12 }, (_, i) => `${String(i + 1).padStart(2, '0')}`);

/** #3: matriz categoria × mês em CSV (`;`, CRLF, BOM); valores em reais com vírgula. */
export function montarCsvCategorias(r: CategoriasAnuaisDto): string {
  const linhas = [...r.categorias, r.semCategoria].filter((c) => c.total !== 0 || c.id !== null);
  return (
    BOM_UTF8 +
    paraCsv([
      [T.categoria, ...MESES.map((m) => `${m}/${r.ano}`), T.total],
      ...linhas.map((c) => [c.nome, ...c.meses, c.total]),
      [textos.anual.total, ...r.totaisPorMes, r.totaisPorMes.reduce((s, v) => s + v, 0)],
    ])
  );
}
