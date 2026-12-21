import { formatarCompetenciaCurta } from '@extrato/shared';
import { useState } from 'react';
import { BarraProporcao } from '../../components/BarraProporcao';
import { BOTAO_SECUNDARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { GrupoDeLista, LinhaDeLista } from '../../components/LinhaDeLista';
import { Valor } from '../../components/Valor';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import { useProjecao } from './api';

const T = textos.parcelas.projecao;

/** #2: quanto de cada mês já está tomado por parcelas e fixos, e quanto sobra da receita fixa. */
export function ProjecaoDosMeses() {
  const consulta = useProjecao(6);
  const formatarBRL = useFormatarBRL();
  const [tabelaAberta, setTabelaAberta] = useState(false);
  const meses = consulta.data?.meses ?? [];
  const maior = Math.max(0, ...meses.map((m) => m.comprometido));
  const semNada = meses.every((m) => m.comprometido === 0 && m.fixosReceita === 0);
  return (
    <section aria-labelledby="projecao-meses" className="flex flex-col gap-2">
      <h2 id="projecao-meses" className="text-xl font-bold">
        {T.titulo}
      </h2>
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.vazio }}>
        {semNada ? (
          <p>{T.vazio}</p>
        ) : (
          <>
            <p className="text-sm">{T.aviso}</p>
            <GrupoDeLista>
              {meses.map((m) => (
                <LinhaDeLista
                  key={m.competencia}
                  titulo={formatarCompetenciaCurta(m.competencia)}
                  subtitulo={textos.parcelas.barraLegenda(
                    formatarBRL(m.parcelas),
                    formatarBRL(m.fixosDespesa),
                  )}
                  extra={
                    <BarraProporcao
                      className="mt-1"
                      total={maior}
                      partes={[
                        { valor: m.parcelas, tom: 'marca' },
                        { valor: m.fixosDespesa, tom: 'alerta' },
                      ]}
                    />
                  }
                  direita={<Valor centavos={m.comprometido} tamanho="pequeno" />}
                />
              ))}
            </GrupoDeLista>
            <div>
              <button
                type="button"
                className={`${BOTAO_SECUNDARIO} lg:hidden`}
                aria-expanded={tabelaAberta}
                aria-controls="tabela-projecao"
                onClick={() => setTabelaAberta((v) => !v)}
              >
                {tabelaAberta ? textos.anual.ocultarTabela : textos.anual.verTabela}
              </button>
            </div>
            <section
              id="tabela-projecao"
              aria-label={T.regiao}
              // biome-ignore lint/a11y/noNoninteractiveTabindex: região rolável precisa de foco por teclado
              tabIndex={0}
              className={`relative min-w-0 overflow-x-auto focus-visible:outline-2 ${tabelaAberta ? '' : 'hidden'} lg:block`}
            >
              <table className="w-full text-sm">
                <caption className="sr-only">{T.titulo}</caption>
                <thead>
                  <tr className="text-left">
                    <th scope="col">{T.colunas.mes}</th>
                    <th scope="col">{T.colunas.parcelas}</th>
                    <th scope="col">{T.colunas.fixos}</th>
                    <th scope="col">{T.colunas.comprometido}</th>
                    <th scope="col">{T.colunas.receita}</th>
                    <th scope="col">{T.colunas.sobra}</th>
                  </tr>
                </thead>
                <tbody>
                  {meses.map((m) => (
                    <tr key={m.competencia} className="border-t border-linha">
                      <th scope="row" className="whitespace-nowrap py-2 pr-3 text-left font-normal">
                        {formatarCompetenciaCurta(m.competencia)}
                      </th>
                      <td className="whitespace-nowrap py-2 pr-3">
                        <Valor centavos={m.parcelas} tamanho="pequeno" />
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3">
                        <Valor centavos={m.fixosDespesa} tamanho="pequeno" />
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3 font-semibold">
                        <Valor centavos={m.comprometido} tamanho="pequeno" />
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3">
                        <Valor centavos={m.fixosReceita} tamanho="pequeno" />
                      </td>
                      <td className="whitespace-nowrap py-2 pr-3">
                        {/* A cor nunca é o único indicador (RNF-17): o rótulo "Falta"/"Sobra" acompanha. */}
                        <span className={m.sobra < 0 ? 'text-perigo' : undefined}>
                          {m.sobra < 0 ? `${T.faltaRotulo} ` : `${T.sobraRotulo} `}
                          <Valor centavos={Math.abs(m.sobra)} tamanho="pequeno" />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        )}
      </EstadoConsulta>
    </section>
  );
}
