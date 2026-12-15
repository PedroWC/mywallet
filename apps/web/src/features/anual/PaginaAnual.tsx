import { formatarBRL, type MesRelatorioDto } from '@extrato/shared';
import { useSearchParams } from 'react-router-dom';
import { useFolhaLancamento } from '../../app/provedores';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { salvarArquivo } from '../../lib/salvar-arquivo';
import { textos } from '../../lib/textos';
import { usePadroes } from '../lancamentos/api';
import { useRelatorioAnual } from './api';
import { montarCsvAnual, nomeArquivoAnual } from './csv-anual';

const T = textos.anual;
/** Mesmos limites de `relatorioAnualQuerySchema`. */
const ANO_MIN = 2000;
const ANO_MAX = 2100;
const BOTAO_ANO =
  'flex min-h-11 min-w-11 items-center justify-center rounded-md border border-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';

const comSinal = (v: number) => (v < 0 ? `−${formatarBRL(-v)}` : formatarBRL(v));
const rotuloMes = (c: string) => `${c.slice(5)}/${c.slice(0, 4)}`;

function Celulas({ m }: { m: Omit<MesRelatorioDto, 'competencia'> }) {
  return (
    <>
      <td className="tabular-nums">{formatarBRL(m.receitas)}</td>
      <td className="tabular-nums">{formatarBRL(m.despesas)}</td>
      <td className="tabular-nums">{formatarBRL(m.aportes)}</td>
      <td className="tabular-nums">{m.metaReserva === null ? '—' : formatarBRL(m.metaReserva)}</td>
      <td className="tabular-nums">{formatarBRL(m.retiradasReserva)}</td>
      <td className="tabular-nums">{comSinal(m.saldo)}</td>
    </>
  );
}

/** S-18: relatório anual com exportação em CSV (HU-26, HU-24 #4). */
export function PaginaAnual() {
  const { abrir } = useFolhaLancamento();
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
        <h1 className="text-xl font-semibold">{ano ?? T.titulo}</h1>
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
              <div>
                <button type="button" className={BOTAO_SECUNDARIO} onClick={exportar}>
                  {T.exportar}
                </button>
              </div>
              <section
                aria-label={T.regiao}
                // biome-ignore lint/a11y/noNoninteractiveTabindex: região rolável precisa de foco por teclado
                tabIndex={0}
                className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-blue-700"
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
                      <tr key={m.competencia} className="border-t border-slate-300 dark:border-slate-700">
                        <th scope="row" className="py-2 text-left font-normal">
                          {rotuloMes(m.competencia)}
                        </th>
                        <Celulas m={m} />
                      </tr>
                    ))}
                    <tr className="border-t-2 border-slate-500 font-semibold">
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
    </section>
  );
}
