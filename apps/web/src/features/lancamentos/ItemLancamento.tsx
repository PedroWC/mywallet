import { descricaoComParcela, formatarBRL, type LancamentoDto } from '@extrato/shared';
import { useId, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { BOTAO_SECUNDARIO } from '../../components/classes';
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
              className="h-6 w-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            />
          </label>
        )}
        <Link to={`/lancamentos/${l.id}`} className="flex min-h-11 flex-1 items-center gap-3 py-2">
          <span className="w-11 text-sm text-slate-600 dark:text-slate-300">{ddmm(l.data)}</span>
          <span className="flex flex-1 flex-col">
            <span className="font-medium">{descricaoComParcela(l.estabelecimento, l.parcela)}</span>
            <span className="text-sm text-slate-600 dark:text-slate-300">{detalhe}</span>
          </span>
          <span className="flex flex-col items-end">
            <span className="tabular-nums">{`${sinal}${formatarBRL(l.valor)}`}</span>
            <span className="text-sm">
              {l.conferido && (
                <>
                  <span aria-hidden="true">✓</span>
                  <span className="sr-only">{T.conferido}</span>
                </>
              )}
              {l.emFaturaFechada && (
                <>
                  <span aria-hidden="true">🔒</span>
                  <span className="sr-only">{textos.lancamento.emFaturaFechada}</span>
                </>
              )}
              {l.aConfirmar && (
                <>
                  <span aria-hidden="true">⏳</span> <span>{T.aConfirmar}</span>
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
            className="flex min-h-11 min-w-11 items-center justify-center rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <span aria-hidden="true">⋯</span>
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
