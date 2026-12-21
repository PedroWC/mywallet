import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useFolhaLancamento } from '../../app/provedores';
import { Aviso } from '../../components/Aviso';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, SUPERFICIE } from '../../components/classes';
import { Icone } from '../../components/Icone';
import { Valor } from '../../components/Valor';
import { formatarCompetencia, formatarData } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useTelaLarga } from '../../lib/useTelaLarga';
import { useCategorias, useMeios, useResponsaveis } from '../cadastros/api';
import { usePreferencias } from '../configuracoes/api';
import { useEtiquetas } from '../etiquetas/api';
import { type FiltroLancamentos, useLancamentos, usePadroes } from './api';
import { BarraEdicaoEmLote } from './BarraEdicaoEmLote';
import { FiltrosLancamentos } from './FiltrosLancamentos';
import { ItemDaFila } from './ItemDaFila';
import { ItemLancamento } from './ItemLancamento';
import { useFilaOffline } from './ProvedorFilaOffline';
import { agruparPorDia, rotuloDoDia } from './por-dia';
import { TabelaLancamentos } from './TabelaLancamentos';

const T = textos.lista;

function deslocar(competencia: string, delta: number): string {
  const [a, m] = competencia.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(a, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** S-06: lista de lançamentos do mês com filtros, total do filtro e paginação infinita (HU-12). */
export function PaginaLancamentos() {
  const padroes = usePadroes();
  const larga = useTelaLarga();
  const { abrir } = useFolhaLancamento();
  const modoOrcamento = usePreferencias().data?.modoOrcamento ?? false;
  const meios = useMeios(true).data?.itens ?? [];
  const responsaveis = useResponsaveis(true).data?.itens ?? [];
  const categorias = useCategorias(true).data?.itens ?? [];
  const etiquetas = useEtiquetas().data?.itens ?? [];

  const [params] = useSearchParams();
  const [competencia, setCompetencia] = useState<string | null>(() => competenciaDaUrl(params));
  const [filtros, setFiltros] = useState<Omit<FiltroLancamentos, 'competencia'>>(() => filtrosDaUrl(params));
  const [painel, setPainel] = useState(false);
  const [busca, setBusca] = useState('');
  const [selecionando, setSelecionando] = useState(false);
  const [marcados, setMarcados] = useState<ReadonlySet<number>>(new Set());
  const [limite, setLimite] = useState(false);
  const botaoSelecionar = useRef<HTMLButtonElement>(null);

  const mes = competencia ?? padroes.data?.hoje.slice(0, 7) ?? '';

  // A seleção vale só para a lista à vista: mudar mês ou filtros (a busca entra via filtros) a limpa.
  useEffect(() => {
    void mes;
    void filtros;
    setMarcados((a) => (a.size === 0 ? a : new Set()));
    setLimite(false);
  }, [mes, filtros]);

  // Busca com debounce de 300 ms.
  useEffect(() => {
    const t = setTimeout(() => {
      const texto = busca.trim() === '' ? undefined : busca.trim();
      setFiltros((f) => (f.texto === texto ? f : { ...f, texto }));
    }, 300);
    return () => clearTimeout(t);
  }, [busca]);

  const filtro: FiltroLancamentos = { competencia: mes, ...limpar(filtros) };
  const consulta = useLancamentos(filtro, mes !== '');
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = consulta;

  const sentinela = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinela.current;
    if (!el || !hasNextPage || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver((entradas) => {
      if (entradas.some((e) => e.isIntersecting) && !isFetchingNextPage) void fetchNextPage();
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  const chips: { chave: string; rotulo: string; remover(): void }[] = [];
  if (filtros.data) {
    chips.push({
      chave: 'data',
      rotulo: formatarData(filtros.data),
      remover: () => mudar({ data: undefined }),
    });
  }
  const meio = meios.find((m) => m.id === filtros.meioId);
  if (meio) chips.push({ chave: 'meio', rotulo: meio.nome, remover: () => mudar({ meioId: undefined }) });
  const resp = responsaveis.find((r) => r.id === filtros.responsavelId);
  if (resp)
    chips.push({
      chave: 'responsavel',
      rotulo: resp.nome,
      remover: () => mudar({ responsavelId: undefined }),
    });
  if (filtros.semCategoria)
    chips.push({
      chave: 'semCategoria',
      rotulo: T.semCategoria,
      remover: () => mudar({ semCategoria: undefined }),
    });
  const cat = categorias.find((c) => c.id === filtros.categoriaId);
  if (cat)
    chips.push({ chave: 'categoria', rotulo: cat.nome, remover: () => mudar({ categoriaId: undefined }) });
  const etiqueta = etiquetas.find((x) => x.id === filtros.etiquetaId);
  if (etiqueta)
    chips.push({
      chave: 'etiqueta',
      rotulo: etiqueta.nome,
      remover: () => mudar({ etiquetaId: undefined }),
    });
  if (filtros.tipo)
    chips.push({
      chave: 'tipo',
      rotulo: textos.lancamento.tipos[filtros.tipo],
      remover: () => mudar({ tipo: undefined }),
    });
  if (filtros.conferido !== undefined) {
    chips.push({
      chave: 'conferido',
      rotulo: filtros.conferido ? T.conferido : T.naoConferido,
      remover: () => mudar({ conferido: undefined }),
    });
  }
  if (filtros.texto) {
    chips.push({
      chave: 'texto',
      rotulo: filtros.texto,
      remover: () => {
        setBusca('');
        mudar({ texto: undefined });
      },
    });
  }

  /** O dia escolhido no calendário só vale no mês dele. */
  function trocarMes(novo: string) {
    setCompetencia(novo);
    setFiltros((f) => (f.data === undefined ? f : { ...f, data: undefined }));
  }

  function mudar(p: Omit<FiltroLancamentos, 'competencia'>) {
    setFiltros((f) => ({ ...f, ...p }));
  }

  function alternar(id: number) {
    setLimite(false);
    setMarcados((atual) => {
      const novo = new Set(atual);
      if (novo.has(id)) novo.delete(id);
      else if (novo.size >= LIMITE_LOTE) setLimite(true);
      else novo.add(id);
      return novo;
    });
  }

  function sairDaSelecao() {
    setSelecionando(false);
    setMarcados(new Set());
    setLimite(false);
    botaoSelecionar.current?.focus();
  }

  const itens = consulta.data?.pages.flatMap((p) => p.itens) ?? [];
  const fila = useFilaOffline();
  const liquido = consulta.data?.pages[0]?.totais.liquido;
  const novo = (
    <button type="button" className={BOTAO_PRIMARIO} onClick={() => abrir()}>
      {textos.nav.novo}
    </button>
  );

  return (
    <section className="flex flex-col gap-3">
      <h1>{T.titulo}</h1>

      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label={T.mesAnterior}
          disabled={mes === ''}
          onClick={() => trocarMes(deslocar(mes, -1))}
          className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-campo focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span aria-hidden="true">‹</span>
        </button>
        <span className="font-medium">{mes && formatarCompetencia(mes)}</span>
        <button
          type="button"
          aria-label={T.proximoMes}
          disabled={mes === ''}
          onClick={() => trocarMes(deslocar(mes, 1))}
          className="flex min-h-11 min-w-11 items-center justify-center rounded-xl border border-campo focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          className={BOTAO_SECUNDARIO}
          aria-expanded={painel}
          onClick={() => setPainel((v) => !v)}
        >
          {T.filtros}
        </button>
        <button
          type="button"
          ref={botaoSelecionar}
          className={BOTAO_SECUNDARIO}
          aria-pressed={selecionando}
          onClick={() => (selecionando ? sairDaSelecao() : setSelecionando(true))}
        >
          {selecionando ? T.sairDaSelecao : T.selecionar}
        </button>
        <div className="flex min-w-0 flex-1 flex-col">
          <label htmlFor="busca-lancamentos" className="sr-only">
            {T.buscar}
          </label>
          <input
            id="busca-lancamentos"
            type="search"
            placeholder={T.buscar}
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            className="min-h-11 w-full min-w-0 rounded-xl border border-campo bg-superficie px-3 text-base text-texto"
          />
        </div>
      </div>
      {painel && <FiltrosLancamentos filtro={filtro} onMudar={mudar} />}

      {chips.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {chips.map((c) => (
            <li key={c.chave}>
              <button
                type="button"
                aria-label={T.removerFiltro(c.rotulo)}
                onClick={c.remover}
                className="inline-flex min-h-11 items-center gap-1 rounded-full border border-campo px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <span>{c.rotulo}</span>
                <Icone nome="fechar" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {liquido !== undefined && (
        <p className="flex items-baseline justify-between rounded-2xl bg-superficie p-4">
          <span className="text-sm">{T.totalDoFiltro}</span>
          <Valor centavos={liquido} tamanho="grande" />
        </p>
      )}

      {fila.itens.length > 0 && (
        <ul aria-label={textos.fila.secao} className={`${SUPERFICIE} divide-y divide-linha px-4`}>
          {fila.itens.map((i) => (
            <ItemDaFila key={i.id} item={i} />
          ))}
        </ul>
      )}
      {padroes.isError ? (
        <div className="flex flex-col items-start gap-3">
          <Aviso tom="erro">{textos.estado.erro}</Aviso>
          <button type="button" className={BOTAO_PRIMARIO} onClick={() => void padroes.refetch()}>
            {textos.estado.tentarDeNovo}
          </button>
        </div>
      ) : consulta.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          <span className="sr-only">{textos.estado.carregando}</span>
          <div aria-hidden="true" className="h-12 animate-pulse rounded-md bg-linha" />
          <div aria-hidden="true" className="h-12 animate-pulse rounded-md bg-linha" />
        </div>
      ) : consulta.isError ? (
        <div className="flex flex-col items-start gap-3">
          <Aviso tom="erro">{textos.estado.erro}</Aviso>
          <button type="button" className={BOTAO_PRIMARIO} onClick={() => void consulta.refetch()}>
            {textos.estado.tentarDeNovo}
          </button>
        </div>
      ) : itens.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p>{T.vazio}</p>
          {novo}
        </div>
      ) : (
        <>
          {limite && <Aviso tom="erro">{T.limiteLote}</Aviso>}
          {larga && !selecionando ? (
            <TabelaLancamentos itens={itens} />
          ) : (
            <div className={`flex flex-col gap-4 ${selecionando ? 'pb-72' : ''}`}>
              {agruparPorDia(itens).map((dia) => (
                <section key={dia.data} aria-labelledby={`dia-${dia.data}`} className="flex flex-col gap-1">
                  <h2
                    id={`dia-${dia.data}`}
                    className="flex items-baseline justify-between gap-2 px-1 text-sm font-semibold text-texto-2"
                  >
                    <span className="first-letter:uppercase">{rotuloDoDia(dia.data)}</span>
                    <span>
                      <span className="sr-only">{T.totalDoDia} </span>
                      <Valor centavos={dia.liquido} tamanho="pequeno" />
                    </span>
                  </h2>
                  <ul className={`${SUPERFICIE} divide-y divide-linha px-4`}>
                    {dia.itens.map((l) => (
                      <ItemLancamento
                        key={l.id}
                        l={l}
                        mostrarGrupo={modoOrcamento}
                        mostrarData={false}
                        {...(selecionando
                          ? { selecao: { marcado: marcados.has(l.id), aoAlternar: () => alternar(l.id) } }
                          : {})}
                      />
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          )}
          <div ref={sentinela} />
          {hasNextPage && (
            <button
              type="button"
              className={BOTAO_SECUNDARIO}
              disabled={isFetchingNextPage}
              onClick={() => void fetchNextPage()}
            >
              {T.carregarMais}
            </button>
          )}
        </>
      )}
      {selecionando && (
        <BarraEdicaoEmLote ids={[...marcados]} aoConcluir={sairDaSelecao} aoCancelar={sairDaSelecao} />
      )}
    </section>
  );
}

const LIMITE_LOTE = 100;
const DATA_VALIDA = /^\d{4}-\d{2}-\d{2}$/;
const COMPETENCIA_VALIDA = /^\d{4}-(0[1-9]|1[0-2])$/;

/** `competencia` da URL só vale no formato AAAA-MM; senão, mês atual. */
function competenciaDaUrl(p: URLSearchParams): string | null {
  const c = p.get('competencia');
  return c !== null && COMPETENCIA_VALIDA.test(c) ? c : null;
}

function inteiro(v: string | null): number | undefined {
  const n = v === null ? Number.NaN : Number(v);
  return Number.isInteger(n) ? n : undefined;
}

/** Filtros iniciais vindos da URL (links do S-04, HU-16). */
function filtrosDaUrl(p: URLSearchParams): Omit<FiltroLancamentos, 'competencia'> {
  const semCategoria = p.get('semCategoria') === 'true';
  const data = p.get('data');
  return limpar({
    data: data !== null && DATA_VALIDA.test(data) ? data : undefined,
    meioId: inteiro(p.get('meioId')),
    responsavelId: inteiro(p.get('responsavelId')),
    categoriaId: semCategoria ? undefined : inteiro(p.get('categoriaId')),
    semCategoria: semCategoria ? true : undefined,
    etiquetaId: inteiro(p.get('etiquetaId')),
  });
}

function limpar<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}
