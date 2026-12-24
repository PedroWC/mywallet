import { adicionarDias, dataNoFuso, diasEntre, FUSO_PADRAO, ultimoDiaDoMes } from '../../../shared-kernel';

const MS_DIA = 86_400_000;

/** O que o cálculo precisa de uma cobrança `PAGA`. O resto é foto do momento do pagamento. */
export type PagamentoNaSequencia = {
  id: number;
  planoId: number;
  pagoEm: Date;
  /** Carência depois do fim deste período. */
  carenciaDias: number;
  /** Carência que valia sobre o período anterior ao pagar: zero se a renovação estava cancelada. */
  toleranciaDias: number;
  /** Fim do teste ou da cortesia do mesmo plano, quando ainda não tinha passado; `null` = não havia. */
  inicioMinimo: Date | null;
};

export type Periodo = { cobrancaId: number; planoId: number; inicio: Date; fim: Date };

export function somarDias(instante: Date, dias: number): Date {
  return new Date(instante.getTime() + dias * MS_DIA);
}

/**
 * Soma meses civis no fuso do negócio, mantendo a hora. Dia que não existe no mês vira o último dia.
 * Campo Grande não tem horário de verão desde 2019: a diferença em dias preserva a hora local.
 */
export function somarMeses(instante: Date, meses: number): Date {
  const origem = dataNoFuso(instante, FUSO_PADRAO);
  const [ano, mes, dia] = origem.split('-').map(Number) as [number, number, number];
  const indice = ano * 12 + (mes - 1) + meses;
  const [anoAlvo, mesAlvo] = [Math.floor(indice / 12), (indice % 12) + 1];
  const primeiro = `${anoAlvo}-${String(mesAlvo).padStart(2, '0')}-01`;
  const alvo = adicionarDias(primeiro, Math.min(dia, ultimoDiaDoMes(anoAlvo, mesAlvo)) - 1);
  return somarDias(instante, diasEntre(origem, alvo));
}

/**
 * RN-COB-02: períodos recalculados em ordem de pagamento. Pagar até o fim do anterior mais a carência continua a
 * sequência (a data não escorrega); depois disso, ou em outro plano, começa outra. Os meses são somados sempre a
 * partir do início da sequência, para que quem começou no dia 31 volte ao 31.
 */
export function calcularPeriodos(pagamentos: readonly PagamentoNaSequencia[]): Periodo[] {
  const emOrdem = [...pagamentos].sort((a, b) => a.pagoEm.getTime() - b.pagoEm.getTime() || a.id - b.id);
  const periodos: Periodo[] = [];
  let ancora = new Date(0);
  let meses = 0;
  for (const p of emOrdem) {
    const anterior = periodos.at(-1);
    const continua =
      anterior !== undefined &&
      anterior.planoId === p.planoId &&
      p.pagoEm.getTime() <= somarDias(anterior.fim, p.toleranciaDias).getTime();
    if (!continua) {
      ancora = p.inicioMinimo && p.inicioMinimo > p.pagoEm ? p.inicioMinimo : p.pagoEm;
      meses = 0;
    }
    periodos.push({
      cobrancaId: p.id,
      planoId: p.planoId,
      inicio: somarMeses(ancora, meses),
      fim: somarMeses(ancora, meses + 1),
    });
    meses += 1;
  }
  return periodos;
}
