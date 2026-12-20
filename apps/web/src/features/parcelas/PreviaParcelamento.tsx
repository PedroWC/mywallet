import { formatarCompetenciaCurta, type PreviaParcelamentoDto } from '@extrato/shared';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';

const T = textos.parcelas;

export interface PreviaParcelamentoProps {
  previa: PreviaParcelamentoDto;
  onConfirmar(): void;
  onVoltar(): void;
  enviando: boolean;
}

/** HU-15: prévia das parcelas antes de gravar (RN-PAR). */
export function PreviaParcelamento({ previa, onConfirmar, onVoltar, enviando }: PreviaParcelamentoProps) {
  const formatarBRL = useFormatarBRL();
  return (
    <section aria-label={T.previa} className="flex flex-col gap-3">
      <h3 className="font-semibold">{T.previa}</h3>
      <ul className="divide-y divide-linha">
        {previa.parcelas.map((p) => (
          <li key={p.numero} className="min-h-11 py-2 tabular-nums">
            {`${p.numero}/${p.total} · ${formatarCompetenciaCurta(p.competencia)} · ${formatarBRL(p.valor)}`}
          </li>
        ))}
      </ul>
      <p className="font-semibold">{T.total(formatarBRL(previa.valorTotal))}</p>
      <div className="flex gap-2">
        <button
          type="button"
          className={`${BOTAO_PRIMARIO} flex-1`}
          aria-busy={enviando || undefined}
          disabled={enviando}
          onClick={onConfirmar}
        >
          {T.confirmar}
        </button>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={onVoltar}>
          {T.voltar}
        </button>
      </div>
    </section>
  );
}
