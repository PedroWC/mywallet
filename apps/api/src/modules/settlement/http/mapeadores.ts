import type { AcertoDto, AReceberDto, ExtratoResponsavelDto, MovimentoAReceberDto } from '@extrato/shared';
import type { SaidaExtrato } from '../application/consultar-extrato';
import type { SaidaListarAReceber } from '../application/listar-a-receber';
import type { Acerto, Movimento } from '../domain';

export const paraAcertoDto = (a: Acerto): AcertoDto => ({
  id: a.id,
  responsavelId: a.responsavelId,
  data: a.data,
  valor: a.valor,
  sentido: a.sentido,
  observacao: a.observacao,
});

export const paraAReceberDto = (s: SaidaListarAReceber): AReceberDto => ({
  itens: s.itens.map((i) => ({
    responsavel: { id: i.responsavel.id, nome: i.responsavel.nome, ativo: i.responsavel.ativo },
    saldo: i.saldo,
    situacao: i.situacao,
  })),
  totalAReceber: s.totalAReceber,
});

const paraMovimentoDto = (m: Movimento): MovimentoAReceberDto =>
  m.origem === 'LANCAMENTO'
    ? {
        origem: 'LANCAMENTO',
        id: m.id,
        data: m.data,
        descricao: m.descricao,
        tipo: m.tipo,
        valor: m.valor,
        parcela: m.parcela,
      }
    : {
        origem: 'ACERTO',
        id: m.id,
        data: m.data,
        descricao: m.descricao,
        sentido: m.sentido,
        valor: m.valor,
      };

export const paraExtratoDto = (e: SaidaExtrato): ExtratoResponsavelDto => ({
  responsavel: { id: e.responsavel.id, nome: e.responsavel.nome, ativo: e.responsavel.ativo },
  saldo: e.saldo,
  situacao: e.situacao,
  movimentos: e.movimentos.map(paraMovimentoDto),
  truncado: e.truncado,
});
