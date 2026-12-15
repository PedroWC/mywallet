import type { LancamentoDto } from '@extrato/shared';

/**
 * RF-LAN-10: base do formulário "Duplicar". Mantém valor, estabelecimento, meio, responsável,
 * categoria, observação e reserva; a data vira hoje e nada de fatura, parcela ou fixo é herdado.
 */
export function paraDuplicar(l: LancamentoDto, hoje: string): LancamentoDto {
  return {
    ...l,
    data: hoje,
    competenciaManual: false,
    conferido: false,
    aConfirmar: false,
    emFaturaFechada: false,
    parcela: null,
    recorrenciaId: null,
  };
}
