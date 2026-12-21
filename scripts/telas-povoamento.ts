/**
 * Montadores dos corpos que o roteiro de capturas (`apps/web/telas/capturar.spec.ts`) envia à API.
 * Aplicam a regra de lançamento por tipo: receita e aporte à reserva não têm categoria, e o aporte
 * também não tem meio de pagamento (`LANCAMENTO_CAMPO_NAO_APLICAVEL`). Puros, para teste sem navegador.
 */

export type TipoDeLancamento = 'DESPESA' | 'RECEITA' | 'APORTE_RESERVA';

const semCategoria = (tipo: TipoDeLancamento) => tipo !== 'DESPESA';

export function corpoDoLancamento(l: {
  tipo?: TipoDeLancamento;
  valor: number;
  data: string;
  estabelecimento: string;
  meio: number;
  categoria?: number | null;
  responsavel: number;
  pagoComReserva?: boolean;
}) {
  const tipo = l.tipo ?? 'DESPESA';
  return {
    tipo,
    valor: l.valor,
    data: l.data,
    estabelecimento: l.estabelecimento,
    meioPagamentoId: tipo === 'APORTE_RESERVA' ? null : l.meio,
    responsavelId: l.responsavel,
    categoriaId: semCategoria(tipo) ? null : (l.categoria ?? null),
    pagoComReserva: l.pagoComReserva ?? false,
    confirmarDuplicidade: true,
  };
}

export function corpoDaRecorrencia(f: {
  descricao: string;
  tipo: TipoDeLancamento;
  valorPadrao: number;
  valorVariavel?: boolean;
  diaMes: number;
  meio: number;
  categoria?: number | null;
  responsavel: number;
  inicioCompetencia: string;
}) {
  return {
    descricao: f.descricao,
    tipo: f.tipo,
    valorPadrao: f.valorPadrao,
    valorVariavel: f.valorVariavel ?? false,
    diaMes: f.diaMes,
    meioPagamentoId: f.tipo === 'APORTE_RESERVA' ? null : f.meio,
    responsavelId: f.responsavel,
    categoriaId: semCategoria(f.tipo) ? null : (f.categoria ?? null),
    inicioCompetencia: f.inicioCompetencia,
  };
}
