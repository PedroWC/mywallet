import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icone } from '../../components/Icone';
import { textos } from '../../lib/textos';

const T = textos.mes;
const LINHA = 'flex min-h-[60px] items-center gap-3 py-2';

/** Grupo único de pendências do mês: fixos não gerados e lançamentos sem categoria. Some sem pendência. */
export function PendenciasMes({
  fixos,
  semCategoria,
  novidadesDeFixo = 0,
}: {
  fixos?: { gerando: boolean; aoGerar(): void; painel: ReactNode };
  semCategoria: number;
  /** #5: sugestões de fixo e avisos de aumento ainda não dispensados. */
  novidadesDeFixo?: number;
}) {
  if (!fixos && semCategoria === 0 && novidadesDeFixo === 0) return null;
  return (
    <section aria-label={T.pendencias} className="rounded-2xl bg-superficie px-4">
      {fixos && (
        <div className={semCategoria > 0 ? 'border-b border-linha' : ''}>
          <div className={LINHA}>
            <Icone nome="alerta" className="size-5 text-alerta-texto" />
            <span className="flex-1 font-medium">{T.fixosPendentes}</span>
            {!fixos.gerando && (
              <button
                type="button"
                aria-label={T.gerarFixos}
                onClick={fixos.aoGerar}
                className="flex min-h-11 items-center rounded-full bg-marca px-4 text-sm font-semibold text-sobre-marca"
              >
                {T.gerar}
              </button>
            )}
          </div>
          {fixos.gerando && <div className="pb-3">{fixos.painel}</div>}
        </div>
      )}
      {novidadesDeFixo > 0 && (
        <Link to="/mais/fixos" className={`${LINHA} ${semCategoria > 0 ? 'border-b border-linha' : ''}`}>
          <Icone nome="alerta" className="size-5 text-texto-2" />
          <span className="flex-1 font-medium">{T.sugestoesDeFixo(novidadesDeFixo)}</span>
          <span className="flex min-h-11 items-center px-2 text-sm font-semibold text-link">{T.ver}</span>
        </Link>
      )}
      {semCategoria > 0 && (
        <Link to="/lancamentos/pendentes" className={LINHA}>
          <Icone nome="etiqueta" className="size-5 text-texto-2" />
          <span className="flex-1 font-medium">{T.pendentes(semCategoria)}</span>
          <span className="flex min-h-11 items-center px-2 text-sm font-semibold text-link">
            {T.classificar}
          </span>
        </Link>
      )}
    </section>
  );
}
