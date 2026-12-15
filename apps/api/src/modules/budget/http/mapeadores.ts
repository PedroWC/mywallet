import type { OrcamentoDto, ResumoMesDto } from '@extrato/shared';
import type { SaidaResumoMes } from '../application/consultar-resumo-mes';
import type { OrcamentoAvaliado } from '../domain';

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
  metaReserva: null,
});
