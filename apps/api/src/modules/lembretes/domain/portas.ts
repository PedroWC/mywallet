import type { Competencia, DataCivil } from '../../../shared-kernel';
import type { Vencimento } from './vencimentos';

export type ContaComLembrete = { usuarioId: number; fuso: string; faturas: boolean; fixos: boolean };
export type CartaoComVencimento = { id: number; nome: string; diaVencimento: number };
export type FixoComVencimento = {
  id: number;
  nome: string;
  diaMes: number;
  inicio: Competencia;
  fim: Competencia | null;
};

/** Leitura dos dados de `registry`, `statement` e `ledger`, implementada por eles e ligada na raiz. */
export interface LeituraParaLembretes<Cx> {
  /** Cartões de crédito ativos com dia de vencimento. */
  cartoes(cx: Cx, usuarioId: number): Promise<CartaoComVencimento[]>;
  /** Vencimentos lidos das faturas importadas, em `[de, ate]`. */
  vencimentosImportados(
    cx: Cx,
    usuarioId: number,
    de: DataCivil,
    ate: DataCivil,
  ): Promise<{ meioId: number; venceEm: DataCivil }[]>;
  /** Meios com lançamento datado de `desde` em diante (parcela futura também conta). */
  cartoesUsadosDesde(cx: Cx, usuarioId: number, desde: DataCivil): Promise<Set<number>>;
  /** Fixos de despesa ativos, fora do cartão de crédito. */
  fixos(cx: Cx, usuarioId: number): Promise<FixoComVencimento[]>;
}

export interface PortasDeLembrete<Cx> extends LeituraParaLembretes<Cx> {
  /** Contas `ATIVO`, sem assinatura `CANCELADA`, com ao menos um lembrete ligado, em lotes por id (RN-LEM-06). */
  contas(cx: Cx, depoisDe: number, limite: number): Promise<ContaComLembrete[]>;
  /** Grava os ainda não avisados e devolve só os que esta chamada gravou (RN-LEM-04). */
  registrar(cx: Cx, usuarioId: number, v: readonly Vencimento[], agora: Date): Promise<Vencimento[]>;
  /** `null` = a conta não existe mais. */
  emailDaConta(cx: Cx, usuarioId: number): Promise<string | null>;
}
