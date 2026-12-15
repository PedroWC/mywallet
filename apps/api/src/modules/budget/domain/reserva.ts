import type { Centavos, Competencia, DataCivil } from '../../../shared-kernel';

/** Linha de `meta_mensal`: vale desde `competencia` até a próxima linha; os dois nulos = sem meta (RF-RES-02). */
export type RegistroMeta = { competencia: Competencia; valor: Centavos | null; percentual: number | null };

export type MetaVigente = (
  | { tipo: 'VALOR'; valor: Centavos }
  | { tipo: 'PERCENTUAL'; percentual: number }
) & { desde: Competencia };

export type MovimentoReserva = { competencia: Competencia; aportes: Centavos; retiradas: Centavos };

/**
 * Um mês da evolução. `saldoAcumulado` é POR COMPETÊNCIA (inclui aportes de data futura dentro do mês),
 * enquanto `SaidaReserva.saldo` é POR DATA, até hoje (RN-RES-05); as duas cifras podem diferir.
 */
export type MesReserva = {
  competencia: Competencia;
  aportes: Centavos;
  retiradas: Centavos;
  saldoAcumulado: Centavos;
  meta: Centavos | null;
};

/** Registro de maior competência <= `c`; sem registro ou com os dois campos nulos = sem meta. */
export function metaVigenteEm(registros: readonly RegistroMeta[], c: Competencia): MetaVigente | null {
  let vigente: RegistroMeta | null = null;
  for (const r of registros) {
    if (
      r.competencia.compare(c) <= 0 &&
      (vigente === null || r.competencia.compare(vigente.competencia) > 0)
    ) {
      vigente = r;
    }
  }
  if (vigente === null) return null;
  if (vigente.valor !== null) return { tipo: 'VALOR', valor: vigente.valor, desde: vigente.competencia };
  if (vigente.percentual !== null) {
    return { tipo: 'PERCENTUAL', percentual: vigente.percentual, desde: vigente.competencia };
  }
  return null;
}

/** Meta de aporte do mês em centavos; percentual sobre as receitas do mês (RN-MES-01), arredondado. */
export function metaDoMes(meta: MetaVigente | null, receitas: Centavos): Centavos | null {
  if (meta === null) return null;
  return meta.tipo === 'VALOR' ? meta.valor : Math.round((receitas * meta.percentual) / 100);
}

export function montarEvolucao(p: {
  periodo: Competencia[];
  movimentos: MovimentoReserva[];
  saldoAntes: Centavos;
  registros: RegistroMeta[];
  receitas: ReadonlyMap<string, Centavos>;
}): MesReserva[] {
  const porMes = new Map(p.movimentos.map((m) => [m.competencia.toString(), m]));
  let acumulado = p.saldoAntes;
  return p.periodo.map((competencia) => {
    const m = porMes.get(competencia.toString());
    const aportes = m?.aportes ?? 0;
    const retiradas = m?.retiradas ?? 0;
    acumulado += aportes - retiradas;
    const meta = metaDoMes(
      metaVigenteEm(p.registros, competencia),
      p.receitas.get(competencia.toString()) ?? 0,
    );
    return { competencia, aportes, retiradas, saldoAcumulado: acumulado, meta };
  });
}

/** Leitura da reserva (docs/06): sempre `usuario_id` do token (RN-ISO-01). */
export interface ConsultaReserva {
  /** Primeira instrução da transação: todas as leituras veem o mesmo retrato. */
  iniciarRetrato(): Promise<void>;
  /** RN-RES-05: aportes − despesas pagas com a reserva, com `data_lancamento <= hoje`. */
  saldoAte(hoje: DataCivil): Promise<Centavos>;
  /** Mesma soma, por competência anterior a `c`. */
  saldoAntesDe(c: Competencia): Promise<Centavos>;
  movimentos(de: Competencia, ate: Competencia): Promise<MovimentoReserva[]>;
  /** Σ RECEITA por competência (`YYYY-MM`), RN-MES-01. */
  receitas(de: Competencia, ate: Competencia): Promise<Map<string, Centavos>>;
  /** Crescente por competência. */
  registrosDeMeta(): Promise<RegistroMeta[]>;
}

export interface RepositorioMetas {
  definir(c: Competencia, m: { valor: Centavos | null; percentual: number | null }): Promise<void>;
}
