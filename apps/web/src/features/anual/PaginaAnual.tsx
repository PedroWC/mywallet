import type { MesRelatorioDto, RelatorioAnualDto } from '@extrato/shared';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFolhaLancamento } from '../../app/provedores';
import { BarraProporcao } from '../../components/BarraProporcao';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { GrupoDeLista, LinhaDeLista } from '../../components/LinhaDeLista';
import { Valor } from '../../components/Valor';
import { salvarArquivo } from '../../lib/salvar-arquivo';
import { textos } from '../../lib/textos';
import { usePadroes } from '../lancamentos/api';
import { useRelatorioAnual } from './api';
import { CategoriasDoAno } from './CategoriasDoAno';
import { montarCsvAnual, nomeArquivoAnual } from './csv-anual';

const T = textos.anual;
/** Mesmos limites de `relatorioAnualQuerySchema`. */
const ANO_MIN = 2000;
const ANO_MAX = 2100;
const BOTAO_ANO =
  'flex min-h-11 min-w-11 items-center justify-center rounded-full border border-campo focus-visible:outline-2 focus-visible:outline-offset-2';

const rotuloMes = (c: string) => `${c.slice(5)}/${c.slice(0, 4)}`;

function nomeDoMes(c: string): string {
  const nome = new Date(Date.UTC(Number(c.slice(0, 4)), Number(c.slice(5)) - 1, 1)).toLocaleDateString(
    'pt-BR',
    { month: 'long', timeZone: 'UTC' },
  );
  return nome.charAt(0).toUpperCase() + nome.slice(1);
}

/** Despesas ÷ receitas em %, arredondado só para exibir; sem receita, não há proporção. */
function usoDaRenda(m: Pick<MesRelatorioDto, 'receitas' | 'despesas'>): number | null {
  return m.receitas > 0 ? Math.round((m.despesas * 100) / m.receitas) : null;
}

function Destaque({ r }: { r: RelatorioAnualDto }) {
  const sobrou = r.totais.saldo >= 0;
  return (
    <section aria-label={T.totaisRegiao} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1 rounded-2xl bg-superficie p-4">
        <p className="text-sm text-texto-2">{sobrou ? T.destaqueSobrou(r.ano) : T.destaqueFaltou(r.ano)}</p>
        <Valor centavos={Math.abs(r.totais.saldo)} tamanho="heroi" tom={sobrou ? 'ok' : 'alerta'} />
      </div>
      <dl className="grid grid-cols-3 gap-2">
        {(
          [
            [T.colunas.receitas, r.totais.receitas],
            [T.colunas.despesas, r.totais.despesas],
            [T.colunas.aportes, r.totais.aportes],
          ] as const
        ).map(([rotulo, valor]) => (
          <div key={rotulo} className="flex min-w-0 flex-col gap-1 rounded-2xl bg-superficie p-3">
            <dt className="text-sm text-texto-2">{rotulo}</dt>
            <dd className="m-0">
              <Valor centavos={valor} tamanho="pequeno" />
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function MesesDoAno({ r }: { r: RelatorioAnualDto }) {
  return (
    <GrupoDeLista titulo={T.mesesTitulo}>
      {r.meses.map((m) => {
        const uso = usoDaRenda(m);
        return (
          <LinhaDeLista
            key={m.competencia}
            para={`/mes?competencia=${m.competencia}`}
            titulo={nomeDoMes(m.competencia)}
            subtitulo={uso === null ? T.semRenda : T.usoDaRenda(uso)}
            extra={
              uso === null ? undefined : (
                <BarraProporcao
                  className="mt-1"
                  total={m.receitas}
                  partes={[{ valor: m.despesas, tom: m.despesas > m.receitas ? 'alerta' : 'marca' }]}
                />
              )
            }
            direita={<Valor centavos={m.saldo} tamanho="pequeno" tom={m.saldo < 0 ? 'alerta' : 'neutro'} />}
          />
        );
      })}
    </GrupoDeLista>
  );
}

function Celulas({ m }: { m: Omit<MesRelatorioDto, 'competencia'> }) {
  return (
    <>
      <td className="whitespace-nowrap py-2 pr-3">
        <Valor centavos={m.receitas} tamanho="pequeno" />
      </td>
      <td className="whitespace-nowrap py-2 pr-3">
        <Valor centavos={m.despesas} tamanho="pequeno" />
      </td>
      <td className="whitespace-nowrap py-2 pr-3">
        <Valor centavos={m.aportes} tamanho="pequeno" />
      </td>
      <td className="whitespace-nowrap py-2 pr-3">
        {m.metaReserva === null ? '—' : <Valor centavos={m.metaReserva} tamanho="pequeno" />}
      </td>
      <td className="whitespace-nowrap py-2 pr-3">
        <Valor centavos={m.retiradasReserva} tamanho="pequeno" />
      </td>
      <td className="whitespace-nowrap py-2 pr-3">
        <Valor centavos={m.saldo} tamanho="pequeno" />
      </td>
    </>
  );
}

/** S-18: relatório anual com exportação em CSV (HU-26, HU-24 #4). */
export function PaginaAnual() {
  const { abrir } = useFolhaLancamento();
  const [tabelaAberta, setTabelaAberta] = useState(false);
  const padroes = usePadroes();
  const [params, setParams] = useSearchParams();
  const anoDeHoje = padroes.data ? Number(padroes.data.hoje.slice(0, 4)) : undefined;
  const daUrl = params.get('ano');
  const valido =
    daUrl !== null && /^\d{4}$/.test(daUrl) && Number(daUrl) >= ANO_MIN && Number(daUrl) <= ANO_MAX;
  const ano = valido ? Number(daUrl) : anoDeHoje;
  const consulta = useRelatorioAnual(ano);
  const r = consulta.data;
  const vazio = r?.meses.every(
    (m) => m.receitas === 0 && m.despesas === 0 && m.aportes === 0 && m.retiradasReserva === 0,
  );

  const irPara = (delta: number) => {
    if (ano !== undefined) setParams({ ano: String(ano + delta) });
  };
  const exportar = () => {
    if (!r) return;
    salvarArquivo(new Blob([montarCsvAnual(r)], { type: 'text/csv;charset=utf-8' }), nomeArquivoAnual(r.ano));
  };

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label={T.anoAnterior}
          disabled={ano === undefined || ano <= ANO_MIN}
          onClick={() => irPara(-1)}
          className={BOTAO_ANO}
        >
          <span aria-hidden="true">‹</span>
        </button>
        <h1>{ano ?? T.titulo}</h1>
        <button
          type="button"
          aria-label={T.proximoAno}
          disabled={ano === undefined || ano >= ANO_MAX}
          onClick={() => irPara(1)}
          className={BOTAO_ANO}
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>
      <EstadoConsulta consulta={padroes.isError ? padroes : consulta} vazio={{ mensagem: '' }}>
        {r &&
          (vazio ? (
            <div className="flex flex-col items-start gap-3">
              <p>{T.vazio}</p>
              <button type="button" className={BOTAO_PRIMARIO} onClick={() => abrir()}>
                {textos.nav.novo}
              </button>
            </div>
          ) : (
            <>
              <Destaque r={r} />
              <MesesDoAno r={r} />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={`${BOTAO_SECUNDARIO} lg:hidden`}
                  aria-expanded={tabelaAberta}
                  aria-controls="tabela-anual"
                  onClick={() => setTabelaAberta((v) => !v)}
                >
                  {tabelaAberta ? T.ocultarTabela : T.verTabela}
                </button>
                <button type="button" className={BOTAO_SECUNDARIO} onClick={exportar}>
                  {T.exportar}
                </button>
              </div>
              <section
                id="tabela-anual"
                aria-label={T.regiao}
                // biome-ignore lint/a11y/noNoninteractiveTabindex: região rolável precisa de foco por teclado
                tabIndex={0}
                className={`relative min-w-0 overflow-x-auto focus-visible:outline-2 ${tabelaAberta ? '' : 'hidden'} lg:block`}
              >
                <table className="w-full text-sm">
                  <caption className="pb-2 text-left text-base font-semibold">
                    {`${T.titulo} ${r.ano}`}
                  </caption>
                  <thead>
                    <tr className="text-left">
                      <th scope="col">{T.colunas.mes}</th>
                      <th scope="col">{T.colunas.receitas}</th>
                      <th scope="col">{T.colunas.despesas}</th>
                      <th scope="col">{T.colunas.aportes}</th>
                      <th scope="col">{T.colunas.meta}</th>
                      <th scope="col">{T.colunas.retiradas}</th>
                      <th scope="col">{T.colunas.saldo}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.meses.map((m) => (
                      <tr key={m.competencia} className="border-t border-linha">
                        <th scope="row" className="whitespace-nowrap py-2 pr-3 text-left font-normal">
                          {rotuloMes(m.competencia)}
                        </th>
                        <Celulas m={m} />
                      </tr>
                    ))}
                    <tr className="border-t-2 border-campo font-semibold">
                      <th scope="row" className="py-2 text-left">
                        {T.total}
                      </th>
                      <Celulas m={r.totais} />
                    </tr>
                  </tbody>
                </table>
              </section>
            </>
          ))}
      </EstadoConsulta>
      <CategoriasDoAno ano={ano} />
    </section>
  );
}
