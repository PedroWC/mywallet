import type { LancamentoDto } from '@extrato/shared';
import type { ItemFila } from '../../lib/fila-offline/tipos';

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

/**
 * T2-O3 F7 (CA-11): "Estornar" abre o estorno com valor, meio, categoria e responsável da despesa de
 * origem; nada é gravado antes de o usuário confirmar. Sem vínculo permanente com a origem.
 */
export function paraEstornar(l: LancamentoDto, hoje: string): LancamentoDto {
  return { ...paraDuplicar(l, hoje), tipo: 'ESTORNO', pagoComReserva: false, abastecimento: null };
}

/**
 * RF-LAN-13: base do formulário ao editar um item da fila. Os nomes dos cadastros ficam vazios porque
 * o modo `novo` só usa os ids (o formulário lê os nomes das listas de ativos).
 */
export function paraEdicaoDaFila(item: ItemFila): LancamentoDto {
  const c = item.corpo;
  return {
    id: 0,
    tipo: c.tipo,
    data: c.data,
    competencia: c.competencia ?? '',
    competenciaManual: typeof c.competencia === 'string',
    estabelecimento: c.estabelecimento,
    observacao: c.observacao,
    valor: c.valor,
    meioPagamento: { id: c.meioPagamentoId, nome: '' },
    responsavel: { id: c.responsavelId, nome: '', titular: false },
    categoria: c.categoriaId === null ? null : { id: c.categoriaId, nome: '', grupoOrcamento: null },
    pagoComReserva: c.pagoComReserva,
    aConfirmar: false,
    conferido: false,
    emFaturaFechada: false,
    divisao: [],
    etiquetas: [],
    criadoEm: item.criadoEm,
  } as unknown as LancamentoDto;
}
