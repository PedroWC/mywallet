import type { SugestaoDeFixoDto } from '@extrato/shared';
import { useState } from 'react';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import { useSugestoesDeFixo } from './api';
import { idDaSugestao, idDoAumento, useDispensadas } from './dispensadas';

const T = textos.fixos.sugestoes;

/** Itens ainda não dispensados; usado também pelo contador do mês. */
export function useNovidadesDeFixo() {
  const consulta = useSugestoesDeFixo();
  const { dispensadas, dispensar } = useDispensadas();
  const sugestoes = (consulta.data?.sugestoes ?? []).filter(
    (s) => !dispensadas.includes(idDaSugestao(s.estabelecimento)),
  );
  const aumentos = (consulta.data?.aumentos ?? []).filter(
    (a) => !dispensadas.includes(idDoAumento(a.recorrenciaId, a.valorAtual)),
  );
  return { sugestoes, aumentos, dispensar };
}

/** #5: despesas que se repetem (criar fixo) e fixos que subiram de valor (aviso). Some sem novidade. */
export function SugestoesDeFixo({
  aoCriar,
  recolhivel = false,
}: {
  aoCriar(s: SugestaoDeFixoDto): void;
  /** UX-04 (CA-F03): na tela de fixos, tudo fica atrás de uma linha "N sugestões". */
  recolhivel?: boolean;
}) {
  const formatarBRL = useFormatarBRL();
  const { sugestoes, aumentos, dispensar } = useNovidadesDeFixo();
  const [aberto, setAberto] = useState(!recolhivel);
  if (sugestoes.length === 0 && aumentos.length === 0) return null;
  if (!aberto) {
    return (
      <button
        type="button"
        aria-expanded={false}
        onClick={() => setAberto(true)}
        className="flex min-h-11 items-center justify-between rounded-2xl bg-superficie px-4 text-left font-medium"
      >
        {textos.fixos.sugestoesContagem(sugestoes.length + aumentos.length)}
        <span aria-hidden="true">+</span>
      </button>
    );
  }
  return (
    <section aria-labelledby="sugestoes-fixo" className="flex flex-col gap-3 rounded-2xl bg-superficie p-4">
      <h2 id="sugestoes-fixo" className="text-xl font-bold">
        {recolhivel ? (
          <button
            type="button"
            aria-expanded
            onClick={() => setAberto(false)}
            className="flex min-h-11 w-full items-center justify-between text-left"
          >
            {T.titulo}
            <span aria-hidden="true">−</span>
          </button>
        ) : (
          T.titulo
        )}
      </h2>
      <ul className="flex flex-col gap-3">
        {sugestoes.map((s) => (
          <li key={s.estabelecimento} className="flex flex-col gap-2">
            <p>{T.descricao(s.estabelecimento, formatarBRL(s.valorMediano), s.diaMes)}</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                aria-label={T.criar(s.estabelecimento)}
                className={BOTAO_PRIMARIO}
                onClick={() => aoCriar(s)}
              >
                {T.criarRotulo}
              </button>
              <button
                type="button"
                aria-label={T.dispensar(s.estabelecimento)}
                className={BOTAO_SECUNDARIO}
                onClick={() => dispensar(idDaSugestao(s.estabelecimento))}
              >
                {T.dispensarRotulo}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {aumentos.length > 0 && (
        <>
          <h3 className="font-semibold">{T.aumentoTitulo}</h3>
          <ul className="flex flex-col gap-3">
            {aumentos.map((a) => (
              <li key={a.recorrenciaId} className="flex flex-col gap-2">
                <p>
                  <span aria-hidden="true">▲ </span>
                  {T.aumento(
                    a.descricao,
                    formatarBRL(a.valorAnterior),
                    formatarBRL(a.valorAtual),
                    a.percentual,
                  )}
                </p>
                <div>
                  <button
                    type="button"
                    aria-label={T.entendi(a.descricao)}
                    className={BOTAO_SECUNDARIO}
                    onClick={() => dispensar(idDoAumento(a.recorrenciaId, a.valorAtual))}
                  >
                    {T.entendiRotulo}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
