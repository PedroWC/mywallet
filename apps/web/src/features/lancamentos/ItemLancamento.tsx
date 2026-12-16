import { descricaoComParcela, formatarBRL, type LancamentoDto } from '@extrato/shared';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BOTAO_SECUNDARIO } from '../../components/classes';
import { Icone } from '../../components/Icone';
import { textos } from '../../lib/textos';
import { ConfirmarExclusao } from './ConfirmarExclusao';

const T = textos.lista;
const DESLIZE_MIN = 60;
const ddmm = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

/** Linha de S-06: toque abre o detalhe; menu `Ações de …` (ou deslizar ≥ 60 px à esquerda). */
export function ItemLancamento({
  l,
  mostrarGrupo,
  selecao,
}: {
  l: LancamentoDto;
  mostrarGrupo: boolean;
  /** RF-LAN-11: presente no modo de seleção; troca o menu de ações pela caixa de seleção. */
  selecao?: { marcado: boolean; aoAlternar(): void };
}) {
  const [menu, setMenu] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const inicio = useRef<{ x: number; y: number } | null>(null);
  const botaoMenu = useRef<HTMLButtonElement>(null);
  const idMenu = useId();

  const grupo =
    mostrarGrupo && l.categoria?.grupoOrcamento ? textos.cadastros.grupos[l.categoria.grupoOrcamento] : null;
  const detalhe = [l.meioPagamento.nome, l.responsavel.nome, grupo].filter(Boolean).join(' · ');
  const sinal = l.tipo === 'DESPESA' || l.tipo === 'APORTE_RESERVA' ? '−' : '';

  return (
    <li
      onTouchStart={(e) => {
        const t = e.touches[0];
        inicio.current = t ? { x: t.clientX, y: t.clientY } : null;
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && menu) {
          e.stopPropagation();
          setMenu(false);
          setExcluindo(false);
          botaoMenu.current?.focus();
        }
      }}
      onTouchEnd={(e) => {
        const fim = e.changedTouches[0];
        const ini = inicio.current;
        if (ini && fim) {
          const dx = ini.x - fim.clientX;
          const dy = Math.abs(ini.y - fim.clientY);
          if (dx >= DESLIZE_MIN && dx > dy) setMenu(true);
        }
        inicio.current = null;
      }}
    >
      <div className="flex items-center">
        {selecao && (
          <label className="flex min-h-11 min-w-11 items-center justify-center">
            <input
              type="checkbox"
              aria-label={T.selecionarItem(l.estabelecimento, ddmm(l.data))}
              checked={selecao.marcado}
              onChange={selecao.aoAlternar}
              className="h-6 w-6 focus-visible:outline-2 focus-visible:outline-offset-2"
            />
          </label>
        )}
        <Link to={`/lancamentos/${l.id}`} className="flex min-h-11 flex-1 items-center gap-3 py-2">
          <span className="w-11 text-sm tabular-nums text-slate-600 dark:text-slate-300">{ddmm(l.data)}</span>
          <span className="flex flex-1 flex-col">
            <span className="font-medium">{descricaoComParcela(l.estabelecimento, l.parcela)}</span>
            <span className="text-sm text-slate-600 dark:text-slate-300">{detalhe}</span>
          </span>
          <span className="flex flex-col items-end">
            <span
              className={`font-semibold tabular-nums ${
                l.tipo === 'RECEITA' ? 'text-emerald-700 dark:text-emerald-400' : ''
              }`}
            >{`${l.tipo === 'RECEITA' ? '+' : ''}${sinal}${formatarBRL(l.valor)}`}</span>
            <span className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-300">
              {l.conferido && (
                <>
                  <Icone nome="check" className="size-4 text-emerald-700 dark:text-emerald-400" />
                  <span className="sr-only">{T.conferido}</span>
                </>
              )}
              {l.emFaturaFechada && (
                <>
                  <Icone nome="cadeado" className="size-4" />
                  <span className="sr-only">{textos.lancamento.emFaturaFechada}</span>
                </>
              )}
              {l.aConfirmar && (
                <>
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900 dark:bg-amber-950 dark:text-amber-200">
                    <Icone nome="relogio" className="size-3.5" />
                    {T.aConfirmar}
                  </span>
                </>
              )}
            </span>
          </span>
        </Link>
        {!selecao && (
          <button
            type="button"
            aria-label={T.acoesDe(l.estabelecimento)}
            ref={botaoMenu}
            aria-expanded={menu}
            aria-controls={idMenu}
            onClick={() => {
              setMenu((v) => !v);
              setExcluindo(false);
            }}
            className="flex min-h-11 min-w-11 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Icone nome="mais" className="size-5" />
          </button>
        )}
      </div>
      {menu && !selecao && (
        <div id={idMenu}>
          {excluindo ? (
            <ConfirmarExclusao
              id={l.id}
              onExcluido={() => setMenu(false)}
              onCancelar={() => setExcluindo(false)}
            />
          ) : (
            <div className="flex gap-2 pb-2">
              <Link to={`/lancamentos/${l.id}`} className={`${BOTAO_SECUNDARIO} inline-flex items-center`}>
                {T.editar}
              </Link>
              <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setExcluindo(true)}>
                {T.excluir}
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}
