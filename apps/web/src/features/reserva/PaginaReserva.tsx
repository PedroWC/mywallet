import { formatarBRL, type MesReservaDto, type MetaReservaDto } from '@extrato/shared';
import { useEffect, useRef, useState } from 'react';
import { useFolhaLancamento } from '../../app/provedores';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Icone } from '../../components/Icone';
import { formatarCompetencia, formatarCompetenciaPorExtenso } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useReserva } from './api';
import { FormMetaReserva } from './FormMetaReserva';

const T = textos.reserva;
const comSinal = (v: number) => (v < 0 ? `−${formatarBRL(-v)}` : formatarBRL(v));

function textoMeta(m: MetaReservaDto | null): string {
  if (!m) return T.semMeta;
  const desde = formatarCompetenciaPorExtenso(m.desde);
  return m.tipo === 'VALOR'
    ? T.metaValor(formatarBRL(m.valor), desde)
    : T.metaPercentual(m.percentual, desde);
}

/** Meta em valor é sempre > 0 (schema); meta 0 = percentual num mês sem receita. */
const semReceita = (m: MesReservaDto | undefined) => m?.meta === 0;

function situacao(m: MesReservaDto) {
  if (m.meta === null) return '—';
  if (semReceita(m)) return <span>{T.situacaoSemReceita}</span>;
  return m.aportes >= m.meta ? (
    <>
      <Icone nome="check" className="mr-1 inline size-4" />
      <span>{T.atingida}</span>
    </>
  ) : (
    <span>{T.abaixo}</span>
  );
}

/** S-17: saldo, meta e evolução dos últimos 12 meses (HU-24). */
export function PaginaReserva() {
  const consulta = useReserva();
  const { abrir } = useFolhaLancamento();
  const [editando, setEditando] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  const focarBotao = useRef(false);

  useEffect(() => {
    if (!editando && focarBotao.current) {
      focarBotao.current = false;
      botao.current?.focus();
    }
  }, [editando]);

  const fechar = () => {
    focarBotao.current = true;
    setEditando(false);
  };

  const r = consulta.data;
  const vazio =
    r !== undefined && r.saldo === 0 && r.evolucao.every((m) => m.aportes === 0 && m.retiradas === 0);
  const atual = r?.evolucao.at(-1);
  const notaFutura = r !== undefined && atual !== undefined && atual.saldoAcumulado !== r.saldo;

  return (
    <section className="flex flex-col gap-4">
      <h1>{T.titulo}</h1>
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: '' }}>
        {r && (
          <>
            <div>
              <p className="text-sm font-medium">{T.saldo}</p>
              <p className="text-2xl font-semibold tabular-nums">{comSinal(r.saldo)}</p>
              {r.saldo < 0 && (
                <p className="flex gap-1 text-sm font-medium text-red-700 dark:text-red-400">
                  <Icone nome="alerta" className="size-4" />
                  <span>{T.negativa}</span>
                </p>
              )}
              {notaFutura && <p className="text-sm">{T.notaFutura}</p>}
            </div>
            <div className="flex flex-col items-start gap-2">
              <p>{textoMeta(r.metaVigente)}</p>
              {r.metaVigente?.tipo === 'PERCENTUAL' && semReceita(atual) && (
                <p className="text-sm">{T.metaSemReceita(r.metaVigente.percentual)}</p>
              )}
              {editando ? (
                <FormMetaReserva aoConcluir={fechar} aoCancelar={fechar} />
              ) : (
                <button
                  ref={botao}
                  type="button"
                  className={BOTAO_SECUNDARIO}
                  onClick={() => setEditando(true)}
                >
                  {T.definirMeta}
                </button>
              )}
            </div>
            {vazio ? (
              <div className="flex flex-col items-start gap-3">
                <p>{T.vazio}</p>
                <button type="button" className={BOTAO_PRIMARIO} onClick={() => abrir()}>
                  {textos.nav.novo}
                </button>
              </div>
            ) : (
              <section
                aria-label={T.regiaoEvolucao}
                // biome-ignore lint/a11y/noNoninteractiveTabindex: região rolável precisa de foco por teclado
                tabIndex={0}
                className="overflow-x-auto focus-visible:outline-2"
              >
                <table className="w-full text-sm">
                  <caption className="pb-2 text-left text-base font-semibold">{T.evolucao}</caption>
                  <thead>
                    <tr className="text-left">
                      <th scope="col">{T.colunas.mes}</th>
                      <th scope="col">{T.colunas.aportes}</th>
                      <th scope="col">{T.colunas.retiradas}</th>
                      <th scope="col">{T.colunas.saldo}</th>
                      <th scope="col">{T.colunas.meta}</th>
                      <th scope="col">{T.colunas.situacao}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.evolucao.map((m) => (
                      <tr key={m.competencia} className="border-t border-slate-300 dark:border-slate-700">
                        <th scope="row" className="py-2 text-left font-normal">
                          {formatarCompetencia(m.competencia)}
                        </th>
                        <td className="tabular-nums">{formatarBRL(m.aportes)}</td>
                        <td className="tabular-nums">{formatarBRL(m.retiradas)}</td>
                        <td className="tabular-nums">{comSinal(m.saldoAcumulado)}</td>
                        <td className="tabular-nums">{m.meta === null ? '—' : formatarBRL(m.meta)}</td>
                        <td>{situacao(m)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </>
        )}
      </EstadoConsulta>
    </section>
  );
}
