import { type Centavos, Competencia } from '../../../shared-kernel';
import type { LinhaCategoriaMes } from './categorias-do-ano';
import { metaDoMes, metaVigenteEm, type RegistroMeta } from './reserva';
import { despesasESaldo } from './resumo';

/** Totais de um mês, na mesma semântica do resumo do mês (RN-MES-03/04); só meses com lançamentos. */
export type LinhaMensal = {
  competencia: Competencia;
  receitas: Centavos;
  /** Mesmas parcelas do resumo do mês (sem despesas pagas com a reserva). */
  despesasFixas: Centavos;
  despesasVariaveis: Centavos;
  estornos: Centavos;
  aportes: Centavos;
  /** DESPESA com `pago_com_reserva`, todos os responsáveis (RN-RES-02). */
  retiradasReserva: Centavos;
};

export type MesRelatorio = {
  competencia: Competencia;
  receitas: Centavos;
  despesas: Centavos;
  aportes: Centavos;
  retiradasReserva: Centavos;
  saldo: Centavos;
  metaReserva: Centavos | null;
};

export type RelatorioAnual = {
  ano: number;
  meses: MesRelatorio[];
  totais: Omit<MesRelatorio, 'competencia'>;
};

/** Agregador por ano (RF-REL-01): 12 meses, ausentes zerados; saldo = receitas − despesas − aportes (RN-MES-04). */
export function montarRelatorioAnual(
  ano: number,
  linhas: readonly LinhaMensal[],
  registros: readonly RegistroMeta[],
): RelatorioAnual {
  const porMes = new Map(linhas.map((l) => [l.competencia.toString(), l]));
  const meses = Array.from({ length: 12 }, (_, i): MesRelatorio => {
    const competencia = Competencia.de(ano, i + 1);
    const l = porMes.get(competencia.toString());
    const receitas = l?.receitas ?? 0;
    const aportes = l?.aportes ?? 0;
    const { despesas, saldo } = despesasESaldo({
      receitas,
      despesasFixas: l?.despesasFixas ?? 0,
      despesasVariaveis: l?.despesasVariaveis ?? 0,
      estornos: l?.estornos ?? 0,
      aportes,
    });
    return {
      competencia,
      receitas,
      despesas,
      aportes,
      retiradasReserva: l?.retiradasReserva ?? 0,
      saldo,
      metaReserva: metaDoMes(metaVigenteEm(registros, competencia), receitas),
    };
  });
  const soma = (f: (m: MesRelatorio) => number): number => meses.reduce((s, m) => s + f(m), 0);
  const metas = meses.flatMap((m) => (m.metaReserva === null ? [] : [m.metaReserva]));
  return {
    ano,
    meses,
    totais: {
      receitas: soma((m) => m.receitas),
      despesas: soma((m) => m.despesas),
      aportes: soma((m) => m.aportes),
      retiradasReserva: soma((m) => m.retiradasReserva),
      saldo: soma((m) => m.saldo),
      metaReserva: metas.length === 0 ? null : metas.reduce((s, v) => s + v, 0),
    },
  };
}

/** Leitura anual do `budget`: sempre `usuario_id` do token (RN-ISO-01). */
export interface ConsultaAnual {
  iniciarRetrato(): Promise<void>;
  /** Um `GROUP BY competencia` de `ano-01` a `ano-12`; `incluirTerceiros` como no resumo do mês (RN-ARE-04). */
  agregarAno(ano: number, o: { incluirTerceiros: boolean }): Promise<LinhaMensal[]>;
  /** Consumo por categoria e mês, com a semântica do resumo do mês (#3, RN-RES-03). */
  categoriasDoAno(ano: number): Promise<LinhaCategoriaMes[]>;
}
