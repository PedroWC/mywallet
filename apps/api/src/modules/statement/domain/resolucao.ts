import { falha, ok, type Result } from '../../../shared-kernel';
import { type LancamentoCandidato, mesmoValor, tipoCompativel } from './casamento/regras';
import { acaoInvalidaParaItem, lancamentoIncompativel } from './erros';
import type { FaturaItem } from './fatura';

export type CampoAjuste = 'VALOR' | 'DATA';

export type AcaoResolucao =
  | { acao: 'CONFIRMAR' }
  | { acao: 'VINCULAR'; lancamento: LancamentoCandidato }
  | { acao: 'CRIAR_LANCAMENTO' }
  | { acao: 'AJUSTAR'; campos: CampoAjuste[] }
  | { acao: 'IGNORAR'; nota: string | null }
  | { acao: 'DESFAZER' };

export interface PlanoResolucao {
  noop: boolean;
  item: Pick<FaturaItem, 'status' | 'lancamentoId' | 'decisaoUsuario' | 'nota' | 'pontuacao'>;
  /** Lançamentos a marcar como conferidos. */
  conferir: number[];
  /** Lançamentos a desmarcar. */
  desconferir: number[];
  criarLancamento: boolean;
  ajustar: CampoAjuste[];
  /** Recasar este item sem o lançamento solto (o lançamento nunca é apagado). */
  recasar: { semLancamentoId: number | null } | null;
}

type Estado = PlanoResolucao['item'];

function plano(item: Estado, extra: Partial<Omit<PlanoResolucao, 'item'>> = {}): Result<PlanoResolucao> {
  return ok({
    noop: false,
    item,
    conferir: [],
    desconferir: [],
    criarLancamento: false,
    ajustar: [],
    recasar: null,
    ...extra,
  });
}

function noop(i: FaturaItem): Result<PlanoResolucao> {
  const { status, lancamentoId, decisaoUsuario, nota, pontuacao } = i;
  return plano({ status, lancamentoId, decisaoUsuario, nota, pontuacao }, { noop: true });
}

const decidido = (
  status: Estado['status'],
  lancamentoId: number | null,
  pontuacao: number | null,
): Estado => ({
  status,
  lancamentoId,
  decisaoUsuario: true,
  nota: null,
  pontuacao,
});

/** Transições do item por ação do usuário (`docs/07` §6, UC-11, HU-20). */
export function planejarResolucao(item: FaturaItem, acao: AcaoResolucao): Result<PlanoResolucao> {
  const { status, lancamentoId: lid } = item;
  switch (acao.acao) {
    case 'CONFIRMAR':
      if (status === 'CONFERIDO') return noop(item);
      if (status !== 'PROVAVEL' || lid === null) return falha(acaoInvalidaParaItem());
      return plano(decidido('CONFERIDO', lid, item.pontuacao), { conferir: [lid] });

    case 'VINCULAR': {
      if (!['PROVAVEL', 'DIVERGENTE', 'SO_NA_FATURA', 'DUPLICADO'].includes(status)) {
        return falha(acaoInvalidaParaItem());
      }
      const l = acao.lancamento;
      if (!tipoCompativel(item.categoria, l.tipo)) return falha(lancamentoIncompativel());
      return mesmoValor(item.valor, l.valor)
        ? plano(decidido('CONFERIDO', l.id, null), { conferir: [l.id] })
        : plano(decidido('DIVERGENTE', l.id, null));
    }

    case 'CRIAR_LANCAMENTO':
      if (status === 'CONFERIDO' && lid !== null) return noop(item);
      if (status !== 'SO_NA_FATURA' && status !== 'DUPLICADO') return falha(acaoInvalidaParaItem());
      return plano(decidido('CONFERIDO', null, null), { criarLancamento: true });

    case 'AJUSTAR':
      if ((status !== 'DIVERGENTE' && status !== 'PROVAVEL') || lid === null || acao.campos.length === 0)
        return falha(acaoInvalidaParaItem());
      return plano(decidido('CONFERIDO', lid, item.pontuacao), {
        conferir: [lid],
        ajustar: [...acao.campos],
      });

    case 'IGNORAR':
      if (status === 'IGNORADO') return noop(item);
      if (!['PROVAVEL', 'DIVERGENTE', 'SO_NA_FATURA', 'DUPLICADO'].includes(status)) {
        return falha(acaoInvalidaParaItem());
      }
      return plano({ ...decidido('IGNORADO', null, null), nota: acao.nota });

    case 'DESFAZER':
      if (status !== 'CONFERIDO' && !(status === 'IGNORADO' && item.decisaoUsuario)) {
        return falha(acaoInvalidaParaItem());
      }
      return plano(
        { status: 'PENDENTE', lancamentoId: null, decisaoUsuario: false, nota: null, pontuacao: null },
        { desconferir: lid === null ? [] : [lid], recasar: { semLancamentoId: lid } },
      );
  }
}
