import type { MesReservaDto, MetaReservaDto } from '@extrato/shared';
import { useEffect, useRef, useState } from 'react';
import { useFolhaLancamento } from '../../app/provedores';
import { BarraProporcao } from '../../components/BarraProporcao';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Icone } from '../../components/Icone';
import { Valor } from '../../components/Valor';
import { formatarCompetencia, formatarCompetenciaPorExtenso } from '../../lib/formatadores';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import { useReserva } from './api';
import { FormMetaReserva } from './FormMetaReserva';

const T = textos.reserva;

function textoMeta(m: MetaReservaDto | null, formatarBRL: (c: number) => string): string {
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
  const formatarBRL = useFormatarBRL();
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

  const maiorSaldo = Math.max(0, ...(r?.evolucao.map((m) => m.saldoAcumulado) ?? []));

  return (
    <section className="flex flex-col gap-4">
      <h1>{T.titulo}</h1>
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: '' }}>
        {r && (
          <>
            <div>
              <p className="text-sm text-texto-2">{T.saldo}</p>
              <p>
                <Valor centavos={r.saldo} tamanho="heroi" tom="neutro" />
              </p>
              {r.saldo < 0 && (
                <p className="flex gap-1 text-sm font-medium text-perigo">
                  <Icone nome="alerta" className="size-4" />
                  <span>{T.negativa}</span>
                </p>
              )}
              {notaFutura && <p className="text-sm">{T.notaFutura}</p>}
            </div>
            <div className="flex flex-col items-start gap-2">
              <p>{textoMeta(r.metaVigente, formatarBRL)}</p>
              {atual?.meta != null && atual.meta > 0 && (
                <div className="flex w-full flex-col gap-1 rounded-2xl bg-superficie p-4">
                  <p className="text-sm text-texto-2">{T.progressoMes}</p>
                  <p className="flex flex-wrap items-baseline gap-x-1">
                    <Valor centavos={atual.aportes} tamanho="grande" />
                    <span className="text-sm text-texto-2">{T.progressoDe}</span>
                    <Valor centavos={atual.meta} tamanho="normal" />
                  </p>
                  <BarraProporcao
                    total={atual.meta}
                    partes={[{ valor: atual.aportes, tom: atual.aportes >= atual.meta ? 'ok' : 'marca' }]}
                  />
                  <p className="text-sm">
                    {T.progressoPct(Math.min(100, Math.floor((atual.aportes * 100) / atual.meta)))}
                  </p>
                </div>
              )}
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
                className="relative min-w-0 overflow-x-auto focus-visible:outline-2"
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
                      <tr key={m.competencia} className="border-t border-linha">
                        <th scope="row" className="whitespace-nowrap py-2 pr-3 text-left font-normal">
                          {formatarCompetencia(m.competencia)}
                        </th>
                        <td className="whitespace-nowrap py-2 pr-3">
                          <Valor centavos={m.aportes} tamanho="pequeno" />
                        </td>
                        <td className="whitespace-nowrap py-2 pr-3">
                          <Valor centavos={m.retiradas} tamanho="pequeno" />
                        </td>
                        <td className="whitespace-nowrap py-2 pr-3">
                          <Valor centavos={m.saldoAcumulado} tamanho="pequeno" />
                          <BarraProporcao
                            className="mt-1"
                            total={maiorSaldo}
                            partes={[{ valor: m.saldoAcumulado, tom: 'marca' }]}
                          />
                        </td>
                        <td className="whitespace-nowrap py-2 pr-3">
                          {m.meta === null ? '—' : <Valor centavos={m.meta} tamanho="pequeno" />}
                        </td>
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
