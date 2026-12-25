import type {
  MesRelatorioDto,
  MetaReservaDto,
  OrcamentoDto,
  RelatorioAnualDto,
  ReservaDto,
  ResumoMesDto,
  TetoCategoriaDto,
} from '@extrato/shared';
import type { SaidaReserva } from '../application/consultar-reserva';
import type { SaidaResumoMes } from '../application/consultar-resumo-mes';
import type { TetoDaCategoria } from '../application/listar-tetos';
import type { MesRelatorio, MetaVigente, OrcamentoAvaliado, RelatorioAnual } from '../domain';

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
  gastoDiario: r.gastoDiario.map((g) => ({ dia: g.dia, total: g.total })),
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
  tetos:
    r.tetos?.map((t) => ({
      categoriaId: t.categoriaId,
      nome: t.nome,
      teto: t.teto,
      consumo: t.consumo,
      uso: t.uso,
      situacao: t.situacao,
    })) ?? null,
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

export const paraTetoCategoriaDto = (t: TetoDaCategoria): TetoCategoriaDto => ({
  categoriaId: t.categoriaId,
  nome: t.nome,
  valor: t.valor,
  desde: t.desde === null ? null : t.desde.toString(),
});

const paraMesRelatorioDto = (m: MesRelatorio): MesRelatorioDto => ({
  competencia: m.competencia.toString(),
  receitas: m.receitas,
  despesas: m.despesas,
  aportes: m.aportes,
  retiradasReserva: m.retiradasReserva,
  saldo: m.saldo,
  metaReserva: m.metaReserva,
});

export const paraRelatorioAnualDto = (r: RelatorioAnual): RelatorioAnualDto => ({
  ano: r.ano,
  meses: r.meses.map(paraMesRelatorioDto),
  totais: {
    receitas: r.totais.receitas,
    despesas: r.totais.despesas,
    aportes: r.totais.aportes,
    retiradasReserva: r.totais.retiradasReserva,
    saldo: r.totais.saldo,
    metaReserva: r.totais.metaReserva,
  },
});
