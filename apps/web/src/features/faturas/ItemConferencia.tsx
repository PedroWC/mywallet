import { descricaoComParcela, formatarBRL, type ItemFaturaDto } from '@extrato/shared';
import { Link } from 'react-router-dom';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { textos } from '../../lib/textos';
import { ddmm, ICONE_STATUS_ITEM, ROTULO_STATUS_ITEM } from './rotulos';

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
      className="flex flex-col gap-1 rounded-md border border-slate-300 p-3 focus-visible:outline-2 focus-visible:outline-blue-700 dark:border-slate-700"
    >
      <span className="flex items-center gap-1 text-sm font-medium">
        <span aria-hidden="true">{ICONE_STATUS_ITEM[item.status]}</span>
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
          <span className="font-medium">{formatarBRL(item.valor)}</span>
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
