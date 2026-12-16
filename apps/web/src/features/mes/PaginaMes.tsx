import { competenciaSchema, LIMITE_MESES_GERACAO } from '@extrato/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useFolhaLancamento } from '../../app/provedores';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Icone } from '../../components/Icone';
import { mensagemDoErro } from '../../lib/erros';
import { formatarCompetencia } from '../../lib/formatadores';
import { salvarArquivo } from '../../lib/salvar-arquivo';
import { textos } from '../../lib/textos';
import { useApi } from '../auth/ProvedorSessao';
import { GerarFixos } from '../fixos/GerarFixos';
import { usePadroes } from '../lancamentos/api';
import { CHAVE_RESUMO_MES, useResumoMes } from './api';
import { BarrasOrcamento } from './BarrasOrcamento';
import { CartaoReserva } from './CartaoReserva';
import { CartaoSaldo } from './CartaoSaldo';
import { ComparacaoMesAnterior } from './ComparacaoMesAnterior';
import { ListaTotais } from './ListaTotais';
import { mesVazio } from './mes-vazio';

const T = textos.mes;
const BOTAO_MES =
  'flex min-h-11 min-w-11 items-center justify-center rounded-full text-slate-700 hover:bg-slate-200 active:bg-slate-300 disabled:opacity-60 dark:text-slate-200 dark:hover:bg-slate-800 dark:active:bg-slate-700';

function deslocar(competencia: string, delta: number): string {
  const [a, m] = competencia.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(a, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function mesesEntre(de: string, ate: string): number {
  const [a1, m1] = de.split('-').map(Number) as [number, number];
  const [a2, m2] = ate.split('-').map(Number) as [number, number];
  return (a2 - a1) * 12 + (m2 - m1);
}

/** S-04: resumo do mês (HU-16, HU-14 #1). */
export function PaginaMes() {
  const { abrir } = useFolhaLancamento();
  const padroes = usePadroes();
  const [params, setParams] = useSearchParams();
  const daUrl = params.get('competencia');
  const mesDeHoje = padroes.data?.hoje.slice(0, 7);
  // Competência inválida na URL (ex.: 2026-13) vale o mês de hoje.
  const competencia = daUrl && competenciaSchema.safeParse(daUrl).success ? daUrl : mesDeHoje;
  const resumo = useResumoMes(competencia);
  // RF-MES-07: se esta consulta falhar, a comparação some e a tela segue de pé.
  const anterior = useResumoMes(competencia ? deslocar(competencia, -1) : undefined);
  const api = useApi();
  const exportar = useMutation({
    mutationFn: async (c: string) => ({ c, ...(await api.baixar(`/lancamentos/exportar?competencia=${c}`)) }),
    onSuccess: ({ c, blob, nomeArquivo }) => salvarArquivo(blob, nomeArquivo ?? `lancamentos-${c}.csv`),
  });
  // O aviso de sucesso/erro da exportação é do mês em que foi pedida: some ao trocar de mês.
  const { reset: limparExportacao } = exportar;
  useEffect(() => {
    if (competencia) limparExportacao();
  }, [competencia, limparExportacao]);
  const qc = useQueryClient();
  const { anunciar } = useAvisos();
  const [gerando, setGerando] = useState(false);

  const r = resumo.data;
  const vazio = r !== undefined && mesVazio(r);
  const podeGerar =
    competencia !== undefined &&
    mesDeHoje !== undefined &&
    mesesEntre(mesDeHoje, competencia) <= LIMITE_MESES_GERACAO;
  const q = competencia ? `competencia=${competencia}` : '';
  const irPara = (delta: number) => {
    if (competencia) setParams({ competencia: deslocar(competencia, delta) });
  };

  const novo = (
    <button type="button" className={BOTAO_PRIMARIO} onClick={() => abrir()}>
      {textos.nav.novo}
    </button>
  );

  const fixos =
    r && r.fixosPendentes > 0 && competencia && podeGerar ? (
      <div className="flex flex-col gap-2 rounded-xl border-l-4 border-amber-600 bg-amber-50 p-3 text-amber-950 dark:bg-amber-950 dark:text-amber-100">
        <p className="flex items-start gap-2 text-sm font-medium">
          <Icone nome="alerta" className="mt-0.5 size-4" />
          <span>{T.fixosPendentes}</span>
        </p>
        {gerando ? (
          <GerarFixos
            competencia={competencia}
            onCancelar={() => setGerando(false)}
            onConcluido={(res) => {
              setGerando(false);
              anunciar(textos.fixos.gerados(res.criados));
              void qc.invalidateQueries({ queryKey: CHAVE_RESUMO_MES });
            }}
          />
        ) : (
          <div>
            <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setGerando(true)}>
              {T.gerarFixos}
            </button>
          </div>
        )}
      </div>
    ) : null;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label={T.mesAnterior}
          disabled={!competencia}
          onClick={() => irPara(-1)}
          className={BOTAO_MES}
        >
          <Icone nome="voltar" />
        </button>
        <h1 className="flex-1 text-center text-xl font-bold capitalize">
          {competencia ? formatarCompetencia(competencia) : textos.paginas.mes}
        </h1>
        <button
          type="button"
          aria-label={T.proximoMes}
          disabled={!competencia}
          onClick={() => irPara(1)}
          className={BOTAO_MES}
        >
          <Icone nome="chevron" />
        </button>
        <Link to="/mais/configuracoes" className={BOTAO_MES}>
          <Icone nome="config" />
          <span className="sr-only">{T.configuracoes}</span>
        </Link>
      </div>

      <EstadoConsulta consulta={padroes.isError ? padroes : resumo} vazio={{ mensagem: '' }}>
        {r &&
          (vazio ? (
            <>
              {fixos}
              <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-400 p-8 text-center dark:border-slate-600">
                <span className="flex size-12 items-center justify-center rounded-full bg-marca-50 text-marca-700 dark:bg-slate-800 dark:text-marca-300">
                  <Icone nome="vazio" className="size-6" />
                </span>
                <p className="text-slate-700 dark:text-slate-300">{T.vazio}</p>
                {novo}
              </div>
            </>
          ) : (
            <>
              <CartaoSaldo
                saldo={r.saldo}
                receitas={r.receitas}
                despesas={r.despesas}
                gastoPorDia={r.gastoPorDia}
                projecao={r.projecao}
                fixosPendentes={r.fixosPendentes}
              />
              <ComparacaoMesAnterior atual={r} anterior={anterior.data} />
              {fixos}
              {r.pendentesClassificacao > 0 && (
                <Link
                  to="/lancamentos/pendentes"
                  className="flex min-h-11 items-center justify-between gap-2 rounded-xl bg-amber-50 px-4 py-2 text-sm font-medium text-amber-950 ring-1 ring-amber-300 dark:bg-amber-950 dark:text-amber-100 dark:ring-amber-800"
                >
                  <span>{T.pendentes(r.pendentesClassificacao)}</span>
                  <Icone nome="chevron" className="size-4" />
                </Link>
              )}
              <CartaoReserva aportes={r.aportes} meta={r.metaReserva} />
              {r.orcamento && <BarrasOrcamento orcamento={r.orcamento} />}
              <ListaTotais
                titulo={T.porCartao}
                linhas={r.porMeio.map((m) => ({
                  chave: String(m.id),
                  rotulo: m.nome,
                  total: m.total,
                  para: `/lancamentos?${q}&meioId=${m.id}`,
                }))}
              />
              <ListaTotais
                titulo={T.porResponsavel}
                linhas={[
                  ...r.porResponsavel.map((p) => ({
                    chave: String(p.id),
                    rotulo: p.nome,
                    total: p.total,
                    para: `/lancamentos?${q}&responsavelId=${p.id}`,
                  })),
                  ...(r.aReceber > 0
                    ? [{ chave: 'a-receber', rotulo: T.aReceber, total: r.aReceber, para: '/mais/a-receber' }]
                    : []),
                ]}
              />
              <ListaTotais
                titulo={T.porCategoria}
                linhas={r.porCategoria.map((c) => ({
                  chave: String(c.id),
                  rotulo: c.nome ?? T.semCategoria,
                  total: c.total,
                  para:
                    c.id === null
                      ? `/lancamentos?${q}&semCategoria=true`
                      : `/lancamentos?${q}&categoriaId=${c.id}`,
                }))}
              />
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Link to={`/lancamentos${q ? `?${q}` : ''}`} className={LINK}>
                  {T.verLancamentos}
                </Link>
                {novo}
                {competencia && (
                  <button
                    type="button"
                    className={BOTAO_SECUNDARIO}
                    disabled={exportar.isPending}
                    onClick={() => exportar.mutate(competencia)}
                  >
                    {exportar.isPending ? T.exportandoCsv : T.exportarCsv}
                  </button>
                )}
              </div>
              {exportar.isError && <Aviso tom="erro">{mensagemDoErro(exportar.error)}</Aviso>}
              {exportar.isSuccess && <Aviso tom="sucesso">{T.csvExportado}</Aviso>}
            </>
          ))}
      </EstadoConsulta>
    </section>
  );
}
