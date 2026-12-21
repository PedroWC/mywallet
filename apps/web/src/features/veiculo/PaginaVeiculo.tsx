import type { EstatisticasVeiculoDto } from '@extrato/shared';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { BOTAO_PRIMARIO, CLASSE_SELECT, SUPERFICIE } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Segmentado } from '../../components/Segmentado';
import { formatarCompetenciaPorExtenso, formatarData, hojeNoFuso } from '../../lib/formatadores';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import { useVeiculos } from '../cadastros/api';
import { useEstatisticasVeiculo } from './api';
import { formatarConsumo, formatarKm, formatarLitros, formatarMilesimos, inicioDoPeriodo } from './formatar';

const T = textos.veiculo;
const PERIODOS = [
  { id: '3', rotulo: T.periodos.tres },
  { id: '6', rotulo: T.periodos.seis },
  { id: '12', rotulo: T.periodos.doze },
];

function Indicador({ rotulo, valor }: { rotulo: string; valor: string }) {
  return (
    <div className={`${SUPERFICIE} flex flex-col gap-1 p-3`}>
      <dt className="text-sm text-texto-2">{rotulo}</dt>
      <dd className="font-mono text-lg font-semibold tabular-nums">{valor}</dd>
    </div>
  );
}

function Grafico({ e }: { e: EstatisticasVeiculoDto }) {
  const pontos = e.serie.map((s) => ({
    mes: s.periodo,
    consumo: s.consumo?.kmPorLitroCentesimos ?? null,
    parcial: (s.consumo?.segmentos ?? 0) === 1,
  }));
  const maior = Math.max(1, ...pontos.map((p) => p.consumo ?? 0));
  return (
    <section aria-labelledby="grafico-veiculo" className="flex flex-col gap-2">
      <h2 id="grafico-veiculo" className="text-xl font-bold">
        {T.graficoTitulo}
      </h2>
      <ul className={`${SUPERFICIE} flex items-end gap-2 overflow-x-auto p-4`} style={{ minHeight: 140 }}>
        {pontos.map((p) => (
          <li key={p.mes} className="flex min-w-10 flex-1 flex-col items-center gap-1">
            <span className="font-mono text-xs tabular-nums">
              {p.consumo === null ? '—' : formatarConsumo(p.consumo)}
            </span>
            <span
              aria-hidden="true"
              className={`w-full rounded-t ${p.consumo === null ? 'h-0.5 bg-linha' : p.parcial ? 'border-2 border-marca' : 'bg-marca'}`}
              style={
                p.consumo === null ? undefined : { height: `${Math.max(6, (p.consumo / maior) * 80)}px` }
              }
            />
            <span className="text-xs text-texto-2">
              {p.mes.slice(5)}/{p.mes.slice(2, 4)}
            </span>
          </li>
        ))}
      </ul>
      <details>
        <summary className="min-h-11 cursor-pointer py-2 text-link">{T.graficoDados}</summary>
        <table className="w-full text-sm">
          <caption className="sr-only">{T.graficoTitulo}</caption>
          <thead>
            <tr>
              <th scope="col" className="text-left">
                Mês
              </th>
              <th scope="col" className="text-right">
                {T.kmPorLitro}
              </th>
            </tr>
          </thead>
          <tbody>
            {pontos.map((p) => (
              <tr key={p.mes}>
                <th scope="row" className="text-left font-normal">
                  {formatarCompetenciaPorExtenso(p.mes)}
                </th>
                <td className="text-right font-mono tabular-nums">
                  {p.consumo === null ? T.semConsumoNoMes : formatarConsumo(p.consumo)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}

function Resultado({ e }: { e: EstatisticasVeiculoDto }) {
  const formatarBRL = useFormatarBRL();
  const t = e.totais;
  const lista = [...e.abastecimentos].reverse();
  return (
    <div className="flex flex-col gap-5">
      <section aria-label={T.consumoMedio} className={`${SUPERFICIE} flex flex-col gap-1 p-4`}>
        <h2 className="text-sm font-semibold text-texto-2">{T.consumoMedio}</h2>
        {t.consumo ? (
          <>
            <p className="font-mono text-4xl font-bold tabular-nums">
              {formatarConsumo(t.consumo.kmPorLitroCentesimos)}{' '}
              <span className="text-lg">{T.kmPorLitro}</span>
            </p>
            <p className="text-sm text-texto-2">
              {T.amostra(t.consumo.segmentos)}
              {t.consumo.segmentos === 1 && ` · ${T.umTrecho}`}
            </p>
          </>
        ) : (
          <>
            <p className="text-2xl font-bold">{T.insuficiente}</p>
            <p className="text-sm text-texto-2">{T.insuficienteDica}</p>
          </>
        )}
      </section>
      <dl className="grid grid-cols-2 gap-3">
        <Indicador rotulo={T.kmRodados} valor={`${formatarKm(t.kmRodados)} km`} />
        <Indicador rotulo={T.gasto} valor={formatarBRL(t.gasto)} />
        <Indicador
          rotulo={T.precoMedio}
          valor={t.precoMedioLitroMilesimos === null ? '—' : formatarMilesimos(t.precoMedioLitroMilesimos)}
        />
        <Indicador
          rotulo={T.custoPorKm}
          valor={t.custoPorKmMilesimos === null ? '—' : formatarMilesimos(t.custoPorKmMilesimos)}
        />
      </dl>
      <Grafico e={e} />
      <section aria-labelledby="lista-abastecimentos" className="flex flex-col gap-2">
        <h2 id="lista-abastecimentos" className="text-xl font-bold">
          {T.abastecimentos}
        </h2>
        <ul className={`${SUPERFICIE} divide-y divide-linha`}>
          {lista.map((a) => (
            <li key={a.lancamentoId} className="flex flex-col gap-0.5 px-4 py-3">
              <div className="flex justify-between gap-2">
                <span className="font-medium">{formatarData(a.data)}</span>
                <span className="font-mono tabular-nums">{formatarBRL(a.valor)}</span>
              </div>
              <p className="text-sm text-texto-2">
                {formatarLitros(a.litrosMl)} L · {formatarKm(a.odometroKm)} km ·{' '}
                {a.tanqueCheio ? T.tanqueCheio : T.parcial}
                {a.kmDesdeAnterior !== null && ` · ${T.desdeAnterior(a.kmDesdeAnterior)}`}
                {a.kmPorLitroCentesimos !== null &&
                  ` · ${formatarConsumo(a.kmPorLitroCentesimos)} ${T.kmPorLitro}`}
              </p>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

/** Funcionalidade 8, F3 (opção A): consumo e custos do veículo por período. */
export function PaginaVeiculo() {
  const veiculos = useVeiculos(true);
  const [escolhido, setEscolhido] = useState<number | undefined>();
  const [meses, setMeses] = useState('12');
  const lista = veiculos.data?.itens ?? [];
  const id = escolhido ?? lista.find((v) => v.ativo)?.id ?? lista[0]?.id;
  const ate = hojeNoFuso();
  const consulta = useEstatisticasVeiculo(id, inicioDoPeriodo(ate, Number(meses)), ate);

  return (
    <section className="flex flex-col gap-4">
      <CabecalhoSubpagina titulo={T.titulo} voltarPara="/mais" rotuloVoltar={textos.paginas.mais} />
      <EstadoConsulta
        consulta={veiculos}
        vazio={{
          mensagem: T.semVeiculo,
          acao: (
            <Link to="/mais/cadastros" className={`${BOTAO_PRIMARIO} inline-flex items-center`}>
              {T.cadastrar}
            </Link>
          ),
        }}
      >
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-sm font-medium">{T.veiculo}</span>
            <select
              className={CLASSE_SELECT}
              value={id ?? ''}
              onChange={(ev) => setEscolhido(Number(ev.target.value))}
            >
              {lista.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.nome}
                  {v.ativo ? '' : ' (inativo)'}
                </option>
              ))}
            </select>
          </label>
          <Segmentado
            rotulo={T.periodo}
            opcoes={PERIODOS}
            valor={meses}
            onChange={setMeses}
            idPainel="painel-veiculo"
          />
        </div>
        <div id="painel-veiculo" role="tabpanel">
          <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.vazio }}>
            {consulta.data && consulta.data.abastecimentos.length === 0 ? (
              <p className="p-8 text-center text-texto-2">{T.vazio}</p>
            ) : (
              consulta.data && <Resultado e={consulta.data} />
            )}
          </EstadoConsulta>
        </div>
      </EstadoConsulta>
    </section>
  );
}
