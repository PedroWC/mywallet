import type { SugestaoDeFixoDto } from '@extrato/shared';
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
export function SugestoesDeFixo({ aoCriar }: { aoCriar(s: SugestaoDeFixoDto): void }) {
  const formatarBRL = useFormatarBRL();
  const { sugestoes, aumentos, dispensar } = useNovidadesDeFixo();
  if (sugestoes.length === 0 && aumentos.length === 0) return null;
  return (
    <section aria-labelledby="sugestoes-fixo" className="flex flex-col gap-3 rounded-2xl bg-superficie p-4">
      <h2 id="sugestoes-fixo" className="text-xl font-bold">
        {T.titulo}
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
