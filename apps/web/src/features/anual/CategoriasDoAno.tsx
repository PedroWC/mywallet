import type { CategoriaAnualDto, CategoriasAnuaisDto } from '@extrato/shared';
import { useState } from 'react';
import { BOTAO_SECUNDARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { GrupoDeLista, LinhaDeLista } from '../../components/LinhaDeLista';
import { Valor } from '../../components/Valor';
import { salvarArquivo } from '../../lib/salvar-arquivo';
import { textos } from '../../lib/textos';
import { useCategoriasDoAno } from './api';
import { montarCsvCategorias } from './csv-categorias';

const T = textos.anual.categorias;
const NOMES_MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function Variacao({ p }: { p: number | null }) {
  if (p === null) {
    return (
      <>
        <span aria-hidden="true">{T.semBase}</span>
        <span className="sr-only">{T.semBaseRotulo}</span>
      </>
    );
  }
  // A cor nunca é o único indicador (RNF-17): o sinal e o texto acompanham.
  return (
    <>
      <span aria-hidden="true" className={p > 0 ? 'text-perigo' : undefined}>
        {p > 0 ? '▲ ' : p < 0 ? '▼ ' : ''}
        {T.variacaoTexto(p)}
      </span>
      <span className="sr-only">{T.variacaoRotulo(p)}</span>
    </>
  );
}

function Linha({ c }: { c: CategoriaAnualDto }) {
  return (
    <tr className="border-t border-linha">
      <th scope="row" className="whitespace-nowrap py-2 pr-3 text-left font-normal">
        {c.nome}
      </th>
      {c.meses.map((v, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 12 posições fixas, uma por mês
        <td key={i} className="whitespace-nowrap py-2 pr-3">
          {v === 0 ? '—' : <Valor centavos={v} tamanho="pequeno" />}
        </td>
      ))}
      <td className="whitespace-nowrap py-2 pr-3 font-semibold">
        <Valor centavos={c.total} tamanho="pequeno" />
      </td>
      <td className="whitespace-nowrap py-2 pr-3">
        <Variacao p={c.variacaoPercentual} />
      </td>
    </tr>
  );
}

/** Doze barras, uma por mês, na escala do maior mês da própria categoria. Decorativa: o total e a variação estão em texto. */
function Minigrafico({ meses }: { meses: number[] }) {
  const maior = Math.max(0, ...meses);
  return (
    <div aria-hidden="true" className="mt-1 flex h-5 items-end gap-0.5">
      {meses.map((v, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: 12 posições fixas, uma por mês
          key={i}
          className="w-full rounded-sm bg-marca"
          style={{
            height: maior > 0 && v > 0 ? `${Math.max(8, (v / maior) * 100)}%` : '2px',
            opacity: v > 0 ? 1 : 0.25,
          }}
        />
      ))}
    </div>
  );
}

function ListaDeCategorias({ r }: { r: CategoriasAnuaisDto }) {
  const linhas = [...r.categorias, ...(r.semCategoria.total !== 0 ? [r.semCategoria] : [])];
  return (
    <GrupoDeLista>
      {linhas.map((c) => (
        <LinhaDeLista
          key={c.id ?? 'sem'}
          titulo={c.nome}
          subtitulo={c.variacaoPercentual === null ? T.semBaseRotulo : T.variacaoRotulo(c.variacaoPercentual)}
          extra={<Minigrafico meses={c.meses} />}
          direita={<Valor centavos={c.total} tamanho="pequeno" />}
        />
      ))}
    </GrupoDeLista>
  );
}

/** #3: matriz categoria × mês do ano, com variação e CSV. */
export function CategoriasDoAno({ ano }: { ano: number | undefined }) {
  const consulta = useCategoriasDoAno(ano);
  const [tabelaAberta, setTabelaAberta] = useState(false);
  const r = consulta.data;
  const semDados = r !== undefined && r.categorias.length === 0 && r.semCategoria.total === 0;
  const exportar = () => {
    if (r) {
      salvarArquivo(new Blob([montarCsvCategorias(r)], { type: 'text/csv;charset=utf-8' }), T.arquivo(r.ano));
    }
  };
  return (
    <section aria-labelledby="categorias-ano" className="flex flex-col gap-3">
      <h2 id="categorias-ano">{T.titulo}</h2>
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: '' }}>
        {r &&
          (semDados ? (
            <p>{T.vazio}</p>
          ) : (
            <>
              <ListaDeCategorias r={r} />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={`${BOTAO_SECUNDARIO} lg:hidden`}
                  aria-expanded={tabelaAberta}
                  aria-controls="tabela-categorias"
                  onClick={() => setTabelaAberta((v) => !v)}
                >
                  {tabelaAberta ? textos.anual.ocultarTabela : textos.anual.verTabela}
                </button>
                <button type="button" className={BOTAO_SECUNDARIO} onClick={exportar}>
                  {T.exportar}
                </button>
              </div>
              <section
                id="tabela-categorias"
                aria-label={T.regiao}
                // biome-ignore lint/a11y/noNoninteractiveTabindex: região rolável precisa de foco por teclado
                tabIndex={0}
                className={`relative min-w-0 overflow-x-auto focus-visible:outline-2 ${tabelaAberta ? '' : 'hidden'} lg:block`}
              >
                <table className="w-full text-sm">
                  <caption className="sr-only">{`${T.titulo} ${r.ano}`}</caption>
                  <thead>
                    <tr className="text-left">
                      <th scope="col">{T.categoria}</th>
                      {NOMES_MES.map((m) => (
                        <th key={m} scope="col">
                          {m}
                        </th>
                      ))}
                      <th scope="col">{T.total}</th>
                      <th scope="col">{T.variacao}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.categorias.map((c) => (
                      <Linha key={c.id ?? 'sem'} c={c} />
                    ))}
                    {r.semCategoria.total !== 0 && <Linha c={r.semCategoria} />}
                  </tbody>
                </table>
              </section>
            </>
          ))}
      </EstadoConsulta>
    </section>
  );
}
