import type {
  CandidatoItemDto,
  ConferenciaDto,
  FaturaResumoDto,
  LancamentoNaFaturaDto,
  ListaFaturasDto,
} from '@extrato/shared';
import type { CandidatoDaFatura } from '../../ledger/application/lancamento-gateway';
import type { CandidatoItem } from '../application/listar-candidatos';
import type { FaturaResumo } from '../application/listar-faturas';
import type { ConferenciaVisao } from '../application/montar-conferencia';

const parcela = (numero: number | null, total: number | null) =>
  numero !== null && total !== null ? { numero, total } : null;

export function paraLancamentoNaFaturaDto(l: CandidatoDaFatura): LancamentoNaFaturaDto {
  return {
    id: l.id,
    data: l.data,
    estabelecimento: l.estabelecimento,
    valor: l.valor,
    tipo: l.tipo,
    responsavel: { id: l.responsavelId, nome: l.responsavelNome },
    parcela: parcela(l.parcelaNumero, l.parcelaTotal),
    conferido: l.conferido,
  };
}

export function paraFaturaResumoDto(f: FaturaResumo): FaturaResumoDto {
  return {
    id: f.id,
    meioPagamento: { id: f.meioPagamentoId, nome: f.meioNome },
    competencia: f.competencia.toString(),
    status: f.status,
    totalFatura: f.totalFatura,
    totalLancado: f.totalLancado,
    diferenca: f.diferenca,
    pendencias: f.pendencias,
    importadaEm: f.importadaEm.toISOString(),
    fechadaEm: f.fechadaEm?.toISOString() ?? null,
  };
}

export const paraListaFaturasDto = (fs: FaturaResumo[]): ListaFaturasDto => ({
  itens: fs.map(paraFaturaResumoDto),
});

export function paraConferenciaDto(v: ConferenciaVisao): ConferenciaDto {
  const f = v.fatura;
  return {
    fatura: {
      ...paraFaturaResumoDto({
        ...f,
        meioNome: v.meio.nome,
        pendencias: v.pendencias,
        totalLancado: v.totalLancado,
        diferenca: v.diferenca,
      }),
      dataFechamento: f.dataFechamento,
      dataVencimento: f.dataVencimento,
      diferencaExtracao: f.diferencaExtracao,
      notaFechamento: f.notaFechamento,
    },
    contagem: v.contagem,
    itens: v.itens.map((i) => ({
      id: i.id,
      ordem: i.ordem,
      data: i.data,
      descricao: i.descricaoOriginal,
      valor: i.valor,
      parcela: parcela(i.parcelaNumero, i.parcelaTotal),
      categoria: i.categoria,
      status: i.status,
      decisaoUsuario: i.decisaoUsuario,
      nota: i.nota,
      lancamento: i.lancamento ? paraLancamentoNaFaturaDto(i.lancamento) : null,
      diferencaValor: i.diferencaValor,
      diferencaDias: i.diferencaDias,
    })),
    naoApareceram: v.naoApareceram.map(paraLancamentoNaFaturaDto),
  };
}

export const paraCandidatosDto = (cs: CandidatoItem[]): { itens: CandidatoItemDto[] } => ({
  itens: cs.map((c) => ({ ...paraLancamentoNaFaturaDto(c), diferencaDias: c.diferencaDias })),
});
