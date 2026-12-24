import { type MetricasDto, type ProporcaoDto, percentual } from '@extrato/shared';
import { type ReactNode, useId } from 'react';
import { Aviso } from '../../components/Aviso';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { SUPERFICIE } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Icone } from '../../components/Icone';
import { Valor } from '../../components/Valor';
import { formatarCompetenciaPorExtenso, nomeDoMes } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useMetricas } from './api';
import { Indicador } from './Indicador';

const T = textos.adminMetricas;

type Mes = MetricasDto['meses'][number];

function Proporcao({ p }: { p: ProporcaoDto }) {
  const pct = percentual(p);
  return (
    <>
      <span aria-hidden="true" className="flex flex-col">
        <span className="font-semibold">{pct === null ? '—' : `${pct}%`}</span>
        <span className="text-xs text-texto-2">{T.de(p.total, p.de)}</span>
      </span>
      <span className="sr-only">{pct === null ? T.semBase : `${T.de(p.total, p.de)} (${pct}%)`}</span>
    </>
  );
}

/** Uma métrica, mês a mês: tabela de duas colunas, com a barra só como apoio visual ao número. */
function Quadro({
  titulo,
  explicacao,
  meses,
  parte,
  className = '',
  children,
}: {
  titulo: string;
  explicacao: string;
  meses: Mes[];
  /** Tamanho da barra, de 0 a 1. */
  parte(m: Mes): number;
  className?: string;
  children(m: Mes): ReactNode;
}) {
  const id = useId();
  return (
    <section className={`${SUPERFICIE} flex flex-col gap-2 p-4 ${className}`.trim()}>
      <div>
        <h3 id={id} className="font-semibold">
          {titulo}
        </h3>
        <p className="text-sm text-texto-2">{explicacao}</p>
      </div>
      <table aria-labelledby={id} className="w-full">
        <thead className="sr-only">
          <tr>
            <th scope="col">{T.mes}</th>
            <th scope="col">{titulo}</th>
          </tr>
        </thead>
        <tbody>
          {meses.map((m) => (
            <tr key={m.mes}>
              <th scope="row" className="w-14 py-1 pr-3 text-left align-middle text-sm font-medium">
                <span aria-hidden="true" className="flex flex-col">
                  <span className="capitalize">{nomeDoMes(m.mes).slice(0, 3)}</span>
                  {m.parcial && <span className="text-xs font-normal text-texto-2">{T.parcial}</span>}
                </span>
                <span className="sr-only">
                  {formatarCompetenciaPorExtenso(m.mes)}
                  {m.parcial ? `, ${T.parcial}` : ''}
                </span>
              </th>
              <td className="py-1">
                <div className="flex min-h-7 items-center gap-3">
                  <span aria-hidden="true" className="h-1.5 flex-1 overflow-hidden rounded-full bg-linha">
                    <span
                      className="block h-full rounded-r bg-marca"
                      style={{ width: `${Math.round(parte(m) * 100)}%` }}
                    />
                  </span>
                  <span className="min-w-16 text-right font-mono text-sm font-medium tabular-nums">
                    {children(m)}
                  </span>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const semDados = (m: Mes) =>
  m.cadastros +
    m.cancelamentos +
    m.recebidoCentavos +
    m.conversaoDoTeste.de +
    m.conversaoDoTeste.emObservacao ===
  0;

function Conteudo({ m }: { m: MetricasDto }) {
  const meses = [...m.meses].reverse();
  const doMaior = (valor: (x: Mes) => number) => {
    const maior = Math.max(1, ...meses.map(valor));
    return (x: Mes) => valor(x) / maior;
  };
  const daProporcao = (qual: 'ativacao' | 'conversaoDoTeste') => (x: Mes) => (percentual(x[qual]) ?? 0) / 100;
  const comObservacao = (texto: string, qual: 'ativacao' | 'conversaoDoTeste') => {
    const abertos = meses
      .filter((x) => x[qual].emObservacao > 0)
      .map((x) => T.emMes(x[qual].emObservacao, nomeDoMes(x.mes)));
    return abertos.length === 0 ? texto : `${texto} ${T.emObservacao(abertos.join(', '))}`;
  };
  return (
    <div className="flex flex-col gap-6">
      {meses.every(semDados) && <Aviso tom="info">{T.nenhum(meses.length)}</Aviso>}
      <dl className="flex flex-wrap gap-3">
        <Indicador className="flex-1 basis-36 justify-between" rotulo={T.pagantes} valor={m.pagantesHoje} />
        <Indicador
          className="flex-1 basis-36 justify-between"
          rotulo={T.recorrente}
          valor={<Valor centavos={m.receitaRecorrenteCentavos} tamanho="grande" className="font-semibold" />}
        />
      </dl>
      <section aria-labelledby="metricas-meses" className="flex flex-col gap-3">
        <h2 id="metricas-meses" className="text-xl font-bold">
          {T.ultimos(meses.length)}
        </h2>
        <div className="grid gap-3 lg:grid-cols-2">
          <Quadro
            titulo={T.cadastros}
            explicacao={T.cadastrosExplicados}
            meses={meses}
            parte={doMaior((x) => x.cadastros)}
          >
            {(x) => x.cadastros}
          </Quadro>
          <Quadro
            titulo={T.cancelamentos}
            explicacao={T.cancelamentosExplicados}
            meses={meses}
            parte={doMaior((x) => x.cancelamentos)}
          >
            {(x) => x.cancelamentos}
          </Quadro>
          <Quadro
            titulo={T.ativacao}
            explicacao={comObservacao(T.ativacaoExplicada, 'ativacao')}
            meses={meses}
            parte={daProporcao('ativacao')}
          >
            {(x) => <Proporcao p={x.ativacao} />}
          </Quadro>
          <Quadro
            titulo={T.conversao}
            explicacao={comObservacao(T.conversaoExplicada, 'conversaoDoTeste')}
            meses={meses}
            parte={daProporcao('conversaoDoTeste')}
          >
            {(x) => <Proporcao p={x.conversaoDoTeste} />}
          </Quadro>
          <Quadro
            titulo={T.recebido}
            explicacao={T.recebidoExplicado}
            meses={meses}
            parte={doMaior((x) => x.recebidoCentavos)}
            className="lg:col-span-2"
          >
            {(x) => <Valor centavos={x.recebidoCentavos} tamanho="pequeno" />}
          </Quadro>
        </div>
      </section>
      <div className="flex flex-col gap-3">
        <details className={`${SUPERFICIE} px-4`}>
          <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 font-semibold">
            {T.comoConta}
            <Icone nome="info" className="size-5" />
          </summary>
          <dl className="flex flex-col gap-2 pb-4 text-sm">
            {T.definicoes.map(([nome, texto]) => (
              <div key={nome}>
                <dt className="font-medium">{nome}</dt>
                <dd className="text-texto-2">{texto}</dd>
              </div>
            ))}
          </dl>
        </details>
        <p className="text-sm text-texto-2">{T.quemFicaFora}</p>
      </div>
    </div>
  );
}

/** S-32 (D3): números do negócio, sem dado de pessoa (RN-MET-01 a RN-MET-04). */
export function PaginaMetricas() {
  const consulta = useMetricas();
  return (
    <section className="flex flex-col gap-4">
      <CabecalhoSubpagina titulo={T.titulo} voltarPara="/mais/admin" rotuloVoltar={textos.admin.titulo} />
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: textos.estado.vazio }}>
        {consulta.data && <Conteudo m={consulta.data} />}
      </EstadoConsulta>
    </section>
  );
}
