import { competenciaSchema, LIMITE_MESES_GERACAO } from '@extrato/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useFolhaLancamento } from '../../app/provedores';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { BOTAO_FANTASMA, BOTAO_PRIMARIO, LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Icone } from '../../components/Icone';
import { Secao } from '../../components/Secao';
import { Segmentado } from '../../components/Segmentado';
import { mensagemDoErro } from '../../lib/erros';
import { formatarCompetenciaPorExtenso, hojeNoFuso, nomeDoMes } from '../../lib/formatadores';
import { salvarArquivo } from '../../lib/salvar-arquivo';
import { textos } from '../../lib/textos';
import { useApi } from '../auth/ProvedorSessao';
import { GerarFixos } from '../fixos/GerarFixos';
import { useNovidadesDeFixo } from '../fixos/SugestoesDeFixo';
import { usePadroes } from '../lancamentos/api';
import { CHAVE_RESUMO_MES, useResumoMes } from './api';
import { BarrasOrcamento } from './BarrasOrcamento';
import { CalendarioDoMes } from './CalendarioDoMes';
import { CartaoReserva } from './CartaoReserva';
import { ComparacaoMesAnterior } from './ComparacaoMesAnterior';
import { diasDoCalendario, limiteDiario } from './calendario';
import { calcularDisponivel } from './disponivel';
import { EsqueletoMes } from './EsqueletoMes';
import { HeroiMes } from './HeroiMes';
import { ListaTotais } from './ListaTotais';
import { mesVazio } from './mes-vazio';
import { PendenciasMes } from './PendenciasMes';
import { TetosDoMes } from './TetosDoMes';

const T = textos.mes;
const BOTAO_MES =
  'flex min-h-11 min-w-11 items-center justify-center rounded-full text-texto-2 hover:bg-superficie disabled:opacity-60';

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
  const novidades = useNovidadesDeFixo();
  const [params, setParams] = useSearchParams();
  const daUrl = params.get('competencia');
  const mesDeHoje = padroes.data?.hoje.slice(0, 7);
  // Competência inválida na URL (ex.: 2026-13) vale o mês de hoje.
  const competencia = daUrl && competenciaSchema.safeParse(daUrl).success ? daUrl : mesDeHoje;
  // Só para as consultas: o resumo não espera os padrões, e o mês do aparelho vale até o servidor responder.
  const aConsultar = competencia ?? hojeNoFuso().slice(0, 7);
  const resumo = useResumoMes(aConsultar);
  // RF-MES-07: se esta consulta falhar, a comparação some e a tela segue de pé.
  const anterior = useResumoMes(deslocar(aConsultar, -1));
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
  const [aba, setAba] = useState('cartao');

  const r = resumo.data;
  const vazio = r !== undefined && mesVazio(r);
  const podeGerar =
    competencia !== undefined &&
    mesDeHoje !== undefined &&
    mesesEntre(mesDeHoje, competencia) <= LIMITE_MESES_GERACAO;
  const hoje = padroes.data?.hoje;
  const q = competencia ? `competencia=${competencia}` : '';
  const irPara = (delta: number) => {
    if (competencia) setParams({ competencia: deslocar(competencia, delta) });
  };

  const novo = (
    <button type="button" className={BOTAO_PRIMARIO} onClick={() => abrir()}>
      {textos.nav.novo}
    </button>
  );

  const pendencias =
    r && competencia ? (
      <PendenciasMes
        semCategoria={r.pendentesClassificacao}
        novidadesDeFixo={novidades.sugestoes.length + novidades.aumentos.length}
        {...(r.fixosPendentes > 0 && podeGerar
          ? {
              fixos: {
                gerando,
                aoGerar: () => setGerando(true),
                painel: (
                  <GerarFixos
                    competencia={competencia}
                    onCancelar={() => setGerando(false)}
                    onConcluido={(res) => {
                      setGerando(false);
                      anunciar(textos.fixos.gerados(res.criados));
                      void qc.invalidateQueries({ queryKey: CHAVE_RESUMO_MES });
                    }}
                  />
                ),
              },
            }
          : {})}
      />
    ) : null;

  const mes = competencia ? nomeDoMes(competencia) : '';
  const tabelaDeHoje = r && hoje ? { d: calcularDisponivel(r, hoje), dias: diasDoCalendario(r, hoje) } : null;
  const temReserva = r !== undefined && (r.metaReserva !== null || r.aportes !== 0);

  const porMeio = (r?.porMeio ?? []).map((m) => ({
    chave: String(m.id),
    rotulo: m.nome,
    total: m.total,
    icone: (m.tipo === 'CREDITO' ? 'cartao' : 'banco') as 'cartao' | 'banco',
    para: `/lancamentos?${q}&meioId=${m.id}`,
  }));
  const porResponsavel = [
    ...(r?.porResponsavel ?? []).map((p) => ({
      chave: String(p.id),
      rotulo: p.nome,
      total: p.total,
      icone: 'pessoas' as const,
      para: `/lancamentos?${q}&responsavelId=${p.id}`,
    })),
    ...(r && r.aReceber > 0
      ? [
          {
            chave: 'a-receber',
            rotulo: T.aReceber,
            total: r.aReceber,
            icone: 'reserva' as const,
            para: '/mais/a-receber',
          },
        ]
      : []),
  ];

  return (
    <section className="flex flex-col gap-6">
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
        <h1 className="min-w-0 flex-1 text-balance text-center text-lg font-bold first-letter:uppercase">
          {competencia ? formatarCompetenciaPorExtenso(competencia) : textos.paginas.mes}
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

      <EstadoConsulta
        consulta={padroes.isError || padroes.isPending ? padroes : resumo}
        vazio={{ mensagem: '' }}
        esqueleto={<EsqueletoMes />}
      >
        {r &&
          (vazio ? (
            <>
              {pendencias}
              <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-linha p-8 text-center">
                <span className="flex size-12 items-center justify-center rounded-full bg-superficie text-texto-2">
                  <Icone nome="vazio" className="size-6" />
                </span>
                <p className="text-texto-2">{T.vazioOrientacao(mes)}</p>
                {novo}
              </div>
            </>
          ) : (
            // 9a F2: a partir de 1024 px o mês vira duas colunas (visão e calendário | totais).
            <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-6">
              <div className="flex flex-col gap-6">
                {tabelaDeHoje && (
                  <HeroiMes
                    mes={mes}
                    d={tabelaDeHoje.d}
                    gastoPorDia={r.gastoPorDia}
                    projecao={r.projecao}
                    receitas={r.receitas}
                    fixosPendentes={r.fixosPendentes}
                  />
                )}
                {r.tetos && <TetosDoMes tetos={r.tetos} competencia={r.competencia} periodo={r.periodo} />}
                {pendencias}
                {tabelaDeHoje && competencia && (
                  <CalendarioDoMes
                    competencia={competencia}
                    dias={tabelaDeHoje.dias}
                    limite={limiteDiario(r)}
                    diaDeHoje={r.periodo === 'ATUAL' && hoje ? Number(hoje.split('-')[2]) : null}
                    linkDoDia={(dia) =>
                      tabelaDeHoje.dias.find((d) => d.dia === dia)?.situacao === 'futuro'
                        ? null
                        : `/lancamentos?competencia=${competencia}&data=${competencia}-${String(dia).padStart(2, '0')}`
                    }
                  />
                )}
                {(temReserva || anterior.data) && (
                  <div className={temReserva && anterior.data ? 'grid grid-cols-[1.15fr_1fr] gap-2' : ''}>
                    <CartaoReserva aportes={r.aportes} meta={r.metaReserva} />
                    <ComparacaoMesAnterior atual={r} anterior={anterior.data} />
                  </div>
                )}
              </div>
              <div className="flex flex-col gap-6">
                <Secao
                  id="titulo-categorias"
                  titulo={T.paraOndeFoi}
                  acao={
                    <Link to={`/lancamentos${q ? `?${q}` : ''}`} className={LINK}>
                      {T.verLancamentos}
                    </Link>
                  }
                >
                  <ListaTotais
                    comBarra
                    linhas={r.porCategoria.map((c) => ({
                      chave: String(c.id),
                      rotulo: c.nome ?? T.semCategoria,
                      total: c.total,
                      icone: c.id === null ? 'sem-categoria' : 'etiqueta',
                      para:
                        c.id === null
                          ? `/lancamentos?${q}&semCategoria=true`
                          : `/lancamentos?${q}&categoriaId=${c.id}`,
                    }))}
                  />
                </Secao>
                <section aria-label={T.totaisPorCartaoOuResponsavel} className="flex flex-col gap-2">
                  <Segmentado
                    rotulo={T.totaisPorCartaoOuResponsavel}
                    opcoes={[
                      { id: 'cartao', rotulo: T.porCartao },
                      { id: 'responsavel', rotulo: T.porResponsavel },
                    ]}
                    valor={aba}
                    onChange={setAba}
                    idPainel="painel-totais"
                  />
                  <div role="tabpanel" id="painel-totais" className="rounded-2xl bg-superficie px-4">
                    <ListaTotais linhas={aba === 'cartao' ? porMeio : porResponsavel} />
                  </div>
                </section>
                {r.orcamento && <BarrasOrcamento orcamento={r.orcamento} />}
                {competencia && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      className={BOTAO_FANTASMA}
                      disabled={exportar.isPending}
                      onClick={() => exportar.mutate(competencia)}
                    >
                      {exportar.isPending ? T.exportandoCsv : T.exportarCsv}
                    </button>
                  </div>
                )}
                {exportar.isError && <Aviso tom="erro">{mensagemDoErro(exportar.error)}</Aviso>}
                {exportar.isSuccess && <Aviso tom="sucesso">{T.csvExportado}</Aviso>}
              </div>
            </div>
          ))}
      </EstadoConsulta>
    </section>
  );
}
