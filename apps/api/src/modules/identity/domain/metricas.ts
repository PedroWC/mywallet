import type { Centavos } from '../../../shared-kernel';

/** `total` de `de`: quem apresenta calcula o percentual, que não existe quando `de` é zero (RN-MET-02). */
export interface Proporcao {
  total: number;
  de: number;
}

export interface MesDeMetricas {
  /** `AAAA-MM`, mês civil de Campo Grande (RN-MET-03). */
  mes: string;
  /** O mês atual ainda não terminou. */
  parcial: boolean;
  cadastros: number;
  /** `emObservacao`: contas com menos de 7 dias, fora da proporção. */
  ativacao: Proporcao & { emObservacao: number };
  conversaoDoTeste: Proporcao;
  cancelamentos: number;
  recebidoCentavos: Centavos;
}

/** D3: números do serviço, sem nome, e-mail, id nem dado financeiro de pessoa (RN-MET-01, RN-MET-02). */
export interface Metricas {
  geradoEm: Date;
  pagantesHoje: number;
  receitaRecorrenteCentavos: Centavos;
  /** Do mais antigo ao atual. */
  meses: MesDeMetricas[];
}

export interface ConsultaMetricas {
  consultar(p: { agora: Date; meses: number }): Promise<Metricas>;
}
