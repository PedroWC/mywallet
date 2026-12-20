import type { StatusItemFatura } from '@extrato/shared';
import { descricaoComParcela, type ItemFaturaDto } from '@extrato/shared';
import { Link } from 'react-router-dom';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, SUPERFICIE } from '../../components/classes';
import { Icone, type NomeIcone } from '../../components/Icone';
import { Valor } from '../../components/Valor';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import { ddmm, ROTULO_STATUS_ITEM } from './rotulos';

/** Selo por status: cor + ícone + rótulo escrito (a cor nunca é o único indicador). */
const ESTILO_STATUS: Record<StatusItemFatura, { borda: string; selo: string; icone: NomeIcone }> = {
  PENDENTE: {
    borda: 'border-campo',
    selo: 'bg-linha text-texto',
    icone: 'relogio',
  },
  CONFERIDO: {
    borda: 'border-ok',
    selo: 'bg-ok-suave text-ok-texto',
    icone: 'check',
  },
  PROVAVEL: {
    borda: 'border-campo',
    selo: 'bg-linha text-texto',
    icone: 'info',
  },
  DIVERGENTE: {
    borda: 'border-alerta',
    selo: 'bg-alerta-suave text-alerta-texto',
    icone: 'alerta',
  },
  SO_NA_FATURA: {
    borda: 'border-alerta',
    selo: 'bg-alerta-suave text-alerta-texto',
    icone: 'pendente',
  },
  DUPLICADO: {
    borda: 'border-alerta',
    selo: 'bg-alerta-suave text-alerta-texto',
    icone: 'parcelas',
  },
  IGNORADO: {
    borda: 'border-campo',
    selo: 'bg-linha text-texto',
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
  const formatarBRL = useFormatarBRL();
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
      className={`${SUPERFICIE} flex flex-col gap-1 border-l-4 p-3 ${ESTILO_STATUS[item.status].borda}`}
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
          <Valor centavos={item.valor} className="font-semibold" />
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
