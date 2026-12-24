import type { VigenciaDaConta } from '../../../application/vigencia-da-assinatura';
import { dataNoFuso, FUSO_PADRAO } from '../../../shared-kernel';
import { somarDias } from './periodo';

export type AvisoDePrazo =
  | 'TESTE_ACABANDO'
  | 'PIX_A_VENCER_5'
  | 'PIX_A_VENCER_1'
  | 'PAGAMENTO_VENCIDO'
  | 'PAGAMENTO_VENCIDO_5'
  | 'VOLTA_AO_GRATUITO';

/** Fim de prazo mais antigo que isto não gera mais aviso: seria notícia velha. */
export const DIAS_DE_AVISO_DO_FIM = 3;

/** RN-COB-10: os avisos de prazo devidos agora. Quem já saiu é barrado pela chave de `aviso_cobranca`. */
export function avisosDevidos(
  v: VigenciaDaConta,
  renovaSozinho: boolean,
  agora: Date,
): { tipo: AvisoDePrazo; referenteA: string }[] {
  const em = (tipo: AvisoDePrazo, d: Date) => [{ tipo, referenteA: dataNoFuso(d, FUSO_PADRAO) }];
  const falta = (d: Date, dias: number) => d <= somarDias(agora, dias);
  if (!v.fimEm || (v.origem !== 'TESTE' && v.origem !== 'PAGA')) return [];
  if (v.fimEm <= agora) {
    return v.fimEm > somarDias(agora, -DIAS_DE_AVISO_DO_FIM) ? em('VOLTA_AO_GRATUITO', v.fimEm) : [];
  }
  if (v.origem === 'TESTE') return falta(v.fimEm, 3) ? em('TESTE_ACABANDO', v.fimEm) : [];
  if (!v.pagoAte || v.renovacaoCanceladaEm) return [];
  if (v.pagoAte > agora) {
    if (renovaSozinho) return [];
    if (falta(v.pagoAte, 1)) return em('PIX_A_VENCER_1', v.pagoAte);
    return falta(v.pagoAte, 5) ? em('PIX_A_VENCER_5', v.pagoAte) : [];
  }
  // O gateway cobra o cartão ao longo do dia: antes disso, "vencido" seria alarme falso.
  if (renovaSozinho && agora < somarDias(v.pagoAte, 1)) return [];
  return em(agora >= somarDias(v.pagoAte, 5) ? 'PAGAMENTO_VENCIDO_5' : 'PAGAMENTO_VENCIDO', v.pagoAte);
}
