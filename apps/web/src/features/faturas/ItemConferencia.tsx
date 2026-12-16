import type { StatusItemFatura } from '@extrato/shared';
import { descricaoComParcela, formatarBRL, type ItemFaturaDto } from '@extrato/shared';
import { Link } from 'react-router-dom';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CARTAO } from '../../components/classes';
import { Icone, type NomeIcone } from '../../components/Icone';
import { textos } from '../../lib/textos';
import { ddmm, ROTULO_STATUS_ITEM } from './rotulos';

/** Selo por status: cor + ícone + rótulo escrito (a cor nunca é o único indicador). */
const ESTILO_STATUS: Record<StatusItemFatura, { borda: string; selo: string; icone: NomeIcone }> = {
  PENDENTE: {
    borda: 'border-slate-400',
    selo: 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200',
    icone: 'relogio',
  },
  CONFERIDO: {
    borda: 'border-emerald-600',
    selo: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
    icone: 'check',
  },
  PROVAVEL: {
    borda: 'border-sky-600',
    selo: 'bg-sky-100 text-sky-900 dark:bg-sky-950 dark:text-sky-200',
    icone: 'info',
  },
  DIVERGENTE: {
    borda: 'border-amber-600',
    selo: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
    icone: 'alerta',
  },
  SO_NA_FATURA: {
    borda: 'border-amber-600',
    selo: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
    icone: 'pendente',
  },
  DUPLICADO: {
    borda: 'border-amber-600',
    selo: 'bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200',
    icone: 'parcelas',
  },
  IGNORADO: {
    borda: 'border-slate-400',
    selo: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    icone: 'fechar',
  },
};

const T = textos.conferencia;

interface Props {
  faturaId: number;
  item: ItemFaturaDto;
  somenteLeitura: boolean;
  ocupado: boolean;
  onConfirmar(): void;
  onAjustar(): void;
  onCriar(): void;
  onIgnorar(): void;
}

/** Linha de item da S-12 com as ações rápidas do wireframe. */
export function ItemConferencia({
  faturaId,
  item,
  somenteLeitura,
  ocupado,
  onConfirmar,
  onAjustar,
  onCriar,
  onIgnorar,
}: Props) {
  const idDescricao = `item-fatura-${item.id}`;
  const l = item.lancamento;
  const credito = item.valor < 0;
  const acao = (rotulo: string, aoClicar: () => void, primaria: boolean) => (
    <button
      type="button"
      disabled={ocupado}
      aria-describedby={idDescricao}
      onClick={aoClicar}
      className={primaria ? BOTAO_PRIMARIO : BOTAO_SECUNDARIO}
    >
      {rotulo}
    </button>
  );
  return (
    <li
      data-item-fatura={item.id}
      tabIndex={-1}
      className={`${CARTAO} flex flex-col gap-1 border-l-4 p-3 ${ESTILO_STATUS[item.status].borda}`}
    >
      <span
        className={`inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${ESTILO_STATUS[item.status].selo}`}
      >
        <Icone nome={ESTILO_STATUS[item.status].icone} className="size-3.5" />
        {ROTULO_STATUS_ITEM[item.status]}
      </span>
      <div className="flex items-baseline justify-between gap-3">
        <span className="min-w-0">
          <span className="text-sm">{ddmm(item.data)}</span>{' '}
          <Link
            id={idDescricao}
            to={`/faturas/${faturaId}/itens/${item.id}`}
            className="inline-flex min-h-11 items-center break-words font-medium underline"
          >
            {descricaoComParcela(item.descricao, item.parcela)}
          </Link>
        </span>
        <span className="shrink-0 text-right">
          <span className="font-semibold tabular-nums">{formatarBRL(item.valor)}</span>
          {credito && <span className="block text-sm">{T.credito}</span>}
        </span>
      </div>
      {l && (
        <p className="text-sm">
          {`${T.noApp}: ${descricaoComParcela(l.estabelecimento, l.parcela)} ${formatarBRL(l.valor)}`}
        </p>
      )}
      {item.status === 'DIVERGENTE' && item.diferencaValor !== null && (
        <p className="text-sm">{T.diferencaDe(formatarBRL(Math.abs(item.diferencaValor)))}</p>
      )}
      {!somenteLeitura && (
        <div className="flex flex-wrap gap-2 pt-1">
          {item.status === 'PROVAVEL' && acao(T.confirmar, onConfirmar, true)}
          {item.status === 'DIVERGENTE' && acao(T.ajustar, onAjustar, true)}
          {item.status === 'SO_NA_FATURA' && acao(T.criar, onCriar, true)}
          {(item.status === 'DIVERGENTE' || item.status === 'SO_NA_FATURA') &&
            acao(T.ignorar, onIgnorar, false)}
        </div>
      )}
    </li>
  );
}
