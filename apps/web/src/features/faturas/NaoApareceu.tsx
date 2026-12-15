import { descricaoComParcela, formatarBRL, type LancamentoNaFaturaDto } from '@extrato/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { BOTAO_SECUNDARIO, LINK } from '../../components/classes';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useMoverCompetencia } from './api';
import { competenciaSeguinte, ddmm } from './rotulos';

const T = textos.conferencia;

interface Props {
  competencia: string;
  lancamentos: LancamentoNaFaturaDto[];
  somenteLeitura: boolean;
}

/** HU-21: lançamentos do cartão que não apareceram na fatura. */
export function NaoApareceu({ competencia, lancamentos, somenteLeitura }: Props) {
  const [aberta, setAberta] = useState(false);
  const mover = useMoverCompetencia();
  if (lancamentos.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <button
        type="button"
        aria-expanded={aberta}
        onClick={() => setAberta((a) => !a)}
        className={`${BOTAO_SECUNDARIO} self-start`}
      >
        {T.naoApareceu(lancamentos.length)}
      </button>
      {aberta && (
        <>
          {mover.isError && <Aviso tom="erro">{mensagemDoErro(mover.error)}</Aviso>}
          <ul className="flex flex-col gap-2">
            {lancamentos.map((l) => (
              <li
                key={l.id}
                className="flex flex-col gap-1 rounded-md border border-slate-300 p-3 dark:border-slate-700"
              >
                <span className="flex justify-between gap-3">
                  <span>
                    <span className="text-sm">{ddmm(l.data)}</span>{' '}
                    <span className="font-medium">{descricaoComParcela(l.estabelecimento, l.parcela)}</span>
                  </span>
                  <span className="font-medium">{formatarBRL(l.valor)}</span>
                </span>
                {!somenteLeitura && (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={mover.isPending}
                      className={BOTAO_SECUNDARIO}
                      onClick={() =>
                        mover.mutate({ lancamentoId: l.id, competencia: competenciaSeguinte(competencia) })
                      }
                    >
                      {T.moverProxima}
                    </button>
                    <Link to={`/lancamentos/${l.id}`} className={LINK}>
                      {T.editar}
                    </Link>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
