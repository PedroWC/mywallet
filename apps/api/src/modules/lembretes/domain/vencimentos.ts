import { adicionarDias, Competencia, type DataCivil, diasEntre } from '../../../shared-kernel';

/** Avisa a partir de 3 dias antes, uma vez por vencimento (RN-LEM-04, D-b da spec). */
export const ANTECEDENCIA_DIAS = 3;
/** Distância máxima entre o dia do calendário e a data da fatura importada (RN-LEM-02). */
export const DIAS_ATE_A_IMPORTADA = 10;
/** Cartão sem lançamento nesse prazo é considerado parado (RN-LEM-02). */
export const DIAS_DE_USO = 60;
const HORA_INICIO = 8;
const HORA_FIM = 20;

export type Vencimento = {
  tipo: 'FATURA' | 'FIXO';
  /** `meio_pagamento.id` na fatura, `recorrencia.id` no fixo. */
  referenciaId: number;
  nome: string;
  /** Data pelo calendário: é a chave do "já avisado". */
  referenteA: DataCivil;
  /** Data mostrada; difere da do calendário quando a fatura importada traz outra. */
  venceEm: DataCivil;
};

/** Datas do dia `dia` (ou do último do mês, RN-REC-02) em `[de, ate]`. */
export function datasEntre(dia: number, de: DataCivil, ate: DataCivil): DataCivil[] {
  const datas: DataCivil[] = [];
  const fim = Competencia.daData(ate);
  for (let c = Competencia.daData(de); c.compare(fim) <= 0; c = c.proxima()) {
    const data = `${c}-${String(Math.min(dia, c.diasNoMes())).padStart(2, '0')}`;
    if (data >= de && data <= ate) datas.push(data);
  }
  return datas;
}

/** Vence de `hoje` a `hoje + ANTECEDENCIA_DIAS`. */
export function naJanela(venceEm: DataCivil, hoje: DataCivil): boolean {
  return venceEm >= hoje && venceEm <= adicionarDias(hoje, ANTECEDENCIA_DIAS);
}

/** Data do PDF a até 10 dias da calculada (a mais próxima); senão, a calculada. */
export function dataDaFatura(calculada: DataCivil, importadas: readonly DataCivil[]): DataCivil {
  const distancia = (d: DataCivil) => Math.abs(diasEntre(calculada, d));
  const [maisProxima] = importadas
    .filter((d) => distancia(d) <= DIAS_ATE_A_IMPORTADA)
    .sort((a, b) => distancia(a) - distancia(b));
  return maisProxima ?? calculada;
}

/** RN-LEM-05: das 8h às 20h no fuso da pessoa. */
export function dentroDoHorario(agora: Date, fuso: string): boolean {
  const hora = Number(
    new Intl.DateTimeFormat('en-US', { timeZone: fuso, hour: '2-digit', hourCycle: 'h23' }).format(agora),
  );
  return hora >= HORA_INICIO && hora < HORA_FIM;
}
