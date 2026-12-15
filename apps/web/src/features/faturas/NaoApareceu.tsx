import { descricaoComParcela, formatarBRL, type LancamentoNaFaturaDto } from '@extrato/shared';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, LINK } from '../../components/classes';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useMoverCompetencia } from './api';
import { competenciaSeguinte, ddmm } from './rotulos';

const T = textos.conferencia;

interface Props {
  competencia: string;
  lancamentos: LancamentoNaFaturaDto[];
  somenteLeitura: boolean;
  /** A lista esvaziou (a seção some): quem chama devolve o foco. */
  aoEsvaziar(): void;
}

/** HU-21: lançamentos do cartão que não apareceram na fatura. */
export function NaoApareceu({ competencia, lancamentos, somenteLeitura, aoEsvaziar }: Props) {
  const [aberta, setAberta] = useState(false);
  const mover = useMoverCompetencia();
  const botao = useRef<HTMLButtonElement>(null);
  // Tamanho da lista no momento em que um lançamento foi movido; o foco só se resolve quando ela encolhe.
  const [movidoDe, setMovidoDe] = useState<number | null>(null);
  const total = lancamentos.length;
  // RN-LAN-08: lançamento já conferido só muda de fatura com confirmação explícita.
  const [confirmar, setConfirmar] = useState<{ lancamentoId: number; detail: string } | null>(null);
  const aposMover = (antes: number) => ({
    onSuccess: () => {
      setConfirmar(null);
      setMovidoDe(antes);
    },
    onError: (e: unknown, v: { lancamentoId: number }) => {
      if (e instanceof ErroApi && e.code === 'CONFIRMACAO_CONFERIDO_NECESSARIA')
        setConfirmar({ lancamentoId: v.lancamentoId, detail: e.detail });
      else setConfirmar(null);
    },
  });
  useEffect(() => {
    if (movidoDe === null || total >= movidoDe) return;
    setMovidoDe(null);
    if (total === 0) aoEsvaziar();
    else botao.current?.focus();
  }, [movidoDe, total, aoEsvaziar]);
  if (lancamentos.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <button
        ref={botao}
        type="button"
        aria-expanded={aberta}
        onClick={() => setAberta((a) => !a)}
        className={`${BOTAO_SECUNDARIO} self-start`}
      >
        {T.naoApareceu(lancamentos.length)}
      </button>
      {aberta && (
        <>
          {confirmar && (
            <Aviso tom="info">
              <p>{confirmar.detail}</p>
              <div className="mt-2">
                <button
                  type="button"
                  className={BOTAO_PRIMARIO}
                  disabled={mover.isPending}
                  onClick={() =>
                    mover.mutate(
                      {
                        lancamentoId: confirmar.lancamentoId,
                        competencia: competenciaSeguinte(competencia),
                        confirmarConferido: true,
                      },
                      aposMover(lancamentos.length),
                    )
                  }
                >
                  {T.confirmarAlteracao}
                </button>
              </div>
            </Aviso>
          )}
          {mover.isError && !confirmar && <Aviso tom="erro">{mensagemDoErro(mover.error)}</Aviso>}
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
                      onClick={() => {
                        const antes = lancamentos.length;
                        mover.mutate(
                          { lancamentoId: l.id, competencia: competenciaSeguinte(competencia) },
                          aposMover(antes),
                        );
                      }}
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
