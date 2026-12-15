import type { MetaReservaDto, OrcamentoDto, ReservaDto, ResumoMesDto } from '@extrato/shared';
import type { SaidaReserva } from '../application/consultar-reserva';
import type { SaidaResumoMes } from '../application/consultar-resumo-mes';
import type { MetaVigente, OrcamentoAvaliado } from '../domain';

const paraOrcamentoDto = (o: OrcamentoAvaliado): OrcamentoDto => ({
  grupos: o.grupos.map((g) => ({
    grupo: g.grupo,
    percentual: g.percentual,
    limite: g.limite,
    consumo: g.consumo,
    uso: g.uso,
    situacao: g.situacao,
  })),
  naoClassificado: o.naoClassificado,
});

/** Com o modo desligado, `orcamento` é `null` e nenhum grupo sai no corpo (D-03, RN-ORC-01). */
export const paraResumoMesDto = (r: SaidaResumoMes): ResumoMesDto => ({
  competencia: r.competencia,
  periodo: r.periodo,
  receitas: r.receitas,
  despesas: r.despesas,
  fixos: r.fixos,
  variaveis: r.variaveis,
  aportes: r.aportes,
  saldo: r.saldo,
  gastoPorDia: r.gastoPorDia,
  projecao: r.projecao,
  porMeio: r.porMeio.map((m) => ({ id: m.id, nome: m.nome, tipo: m.tipo, total: m.total })),
  porResponsavel: r.porResponsavel.map((p) => ({
    id: p.id,
    nome: p.nome,
    titular: p.titular,
    total: p.total,
  })),
  porCategoria: r.porCategoria.map((c) => ({ id: c.id, nome: c.nome, total: c.total })),
  aReceber: r.aReceber,
  fixosPendentes: r.fixosPendentes,
  pendentesClassificacao: r.pendentesClassificacao,
  orcamento: r.orcamento === null ? null : paraOrcamentoDto(r.orcamento),
  metaReserva: r.metaReserva,
});

const paraMetaDto = (m: MetaVigente): MetaReservaDto =>
  m.tipo === 'VALOR'
    ? { tipo: 'VALOR', valor: m.valor, desde: m.desde.toString() }
    : { tipo: 'PERCENTUAL', percentual: m.percentual, desde: m.desde.toString() };

export const paraReservaDto = (r: SaidaReserva): ReservaDto => ({
  saldo: r.saldo,
  hoje: r.hoje,
  metaVigente: r.metaVigente === null ? null : paraMetaDto(r.metaVigente),
  evolucao: r.evolucao.map((m) => ({
    competencia: m.competencia.toString(),
    aportes: m.aportes,
    retiradas: m.retiradas,
    saldoAcumulado: m.saldoAcumulado,
    meta: m.meta,
  })),
});
