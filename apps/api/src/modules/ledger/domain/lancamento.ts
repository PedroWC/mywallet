import type { Centavos, Competencia, ConvencaoCompetencia, DataCivil } from '../../../shared-kernel';

export type TipoLancamento = 'DESPESA' | 'RECEITA' | 'ESTORNO' | 'APORTE_RESERVA';

/** De onde veio o lançamento: digitado no app ou criado por um token de API (agente externo). */
export type OrigemLancamento = 'APP' | 'AGENTE';

/** RN-LAN-01: receita e estorno entram; despesa e aporte à reserva saem. */
export function efeito(t: TipoLancamento): 'SAIDA' | 'ENTRADA' {
  return t === 'RECEITA' || t === 'ESTORNO' ? 'ENTRADA' : 'SAIDA';
}

export interface DadosLancamento {
  tipo: TipoLancamento;
  data: DataCivil;
  competencia: Competencia;
  competenciaManual: boolean;
  estabelecimento: string;
  estabelecimentoNormalizado: string;
  observacao: string | null;
  valor: Centavos;
  /** Nulo só em `APORTE_RESERVA` (RN-RES-07). */
  meioPagamentoId: number | null;
  responsavelId: number;
  categoriaId: number | null;
  pagoComReserva: boolean;
  aConfirmar: boolean;
  conferido: boolean;
  conferidoEm: Date | null;
  parcelamentoId: number | null;
  recorrenciaId: number | null;
  parcelaNumero: number | null;
  importacaoId: number | null;
  chaveImportacao: string | null;
}

export interface Lancamento extends DadosLancamento {
  id: number;
  origem: OrigemLancamento;
  criadoEm: Date;
}

export type LancamentoVisao = Lancamento & {
  meioNome: string | null;
  responsavelNome: string;
  responsavelTitular: boolean;
  categoriaNome: string | null;
  categoriaGrupo: string | null;
  parcelaTotal: number | null;
};

export interface EntradaLancamento {
  tipo: TipoLancamento;
  valor: Centavos;
  data: DataCivil;
  estabelecimento: string;
  observacao: string | null;
  meioPagamentoId: number | null;
  responsavelId: number;
  categoriaId: number | null;
  pagoComReserva: boolean;
  /** `AAAA-MM` informada pelo usuário; `null` = automática. */
  competencia: string | null;
}

/**
 * Entrada da alteração (PUT): `competencia` omitida mantém a manual ou a gravada quando data e meio
 * não mudam; `null` volta à automática; string = manual (RN-LAN-04/05).
 */
export type EntradaAlteracao = Omit<EntradaLancamento, 'competencia'> & {
  competencia?: string | null | undefined;
};

export interface MeioParaCompetencia {
  tipo: string;
  diaFechamento: number | null;
  /** Preferência do usuário: mês do fechamento ou do início do ciclo (RN-LAN-03). */
  convencao: ConvencaoCompetencia;
}
