import { formatarCompetenciaCurta, type ItemFaturaDto } from '@extrato/shared';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useFolhaLancamento } from '../../app/provedores';
import { Aviso } from '../../components/Aviso';
import { BOTAO_SECUNDARIO, LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useConferencia, useReprocessar, useResolverItem } from './api';
import { ExcluirFatura } from './ExcluirFatura';
import { FecharFatura } from './FecharFatura';
import { ItemConferencia } from './ItemConferencia';
import { NaoApareceu } from './NaoApareceu';
import { type FiltroStatus, ResumoConferencia } from './ResumoConferencia';
import { camposDeAjuste, ROTULO_STATUS_FATURA } from './rotulos';

const T = textos.conferencia;

export function paraFolha(faturaId: number, i: ItemFaturaDto) {
  return {
    faturaId,
    itemId: i.id,
    data: i.data,
    descricao: i.descricao,
    valor: i.valor,
    tipo: i.valor < 0 ? ('ESTORNO' as const) : ('DESPESA' as const),
  };
}

/** S-12: conferência da fatura (HU-19, HU-20, HU-21). */
export function PaginaConferencia() {
  const { id } = useParams();
  const faturaId = Number(id);
  const valido = Number.isInteger(faturaId) && faturaId > 0;
  const consulta = useConferencia(faturaId);
  const resolver = useResolverItem(faturaId);
  const reprocessar = useReprocessar(faturaId);
  const { abrir } = useFolhaLancamento();
  const [filtro, setFiltro] = useState<FiltroStatus>('TODOS');
  const [ignorado, setIgnorado] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const foco = (useLocation().state as { focoItem?: number } | null)?.focoItem;
  const carregada = consulta.data !== undefined;
  const titulo = useRef<HTMLHeadingElement>(null);
  const [focoPos, setFocoPos] = useState<{ itemId: number; n: number } | null>(null);

  // Depois de uma ação, o foco fica no item; se ele saiu da lista filtrada, no chip ativo (ou no título).
  useEffect(() => {
    if (!focoPos) return;
    const item = document.querySelector<HTMLElement>(`[data-item-fatura="${focoPos.itemId}"]`);
    const chip = document.querySelector<HTMLElement>('[data-chips-status] [aria-pressed="true"]');
    (item ?? chip ?? titulo.current)?.focus();
    setFocoPos(null);
  }, [focoPos]);

  // Volta da S-13: foco no item tratado.
  useEffect(() => {
    if (foco === undefined || !carregada) return;
    document.querySelector<HTMLElement>(`[data-item-fatura="${foco}"]`)?.focus();
  }, [foco, carregada]);

  if (!valido || (consulta.error instanceof ErroApi && consulta.error.status === 404)) {
    return (
      <section className="flex flex-col gap-3">
        <Aviso tom="erro">{T.naoEncontrada}</Aviso>
        <Link to="/faturas" className={LINK}>
          {T.voltarFaturas}
        </Link>
      </section>
    );
  }

  const dados = consulta.data;
  const somenteLeitura = dados?.fatura.status === 'FECHADA';
  const efetivo = dados && filtro !== 'TODOS' && dados.contagem[filtro] === 0 ? 'TODOS' : filtro;

  const itensVisiveis = (dados?.itens ?? []).filter((i) => efetivo === 'TODOS' || i.status === efetivo);

  async function agir(item: ItemFaturaDto, corpo: Record<string, unknown>) {
    setErro(null);
    try {
      await resolver.mutateAsync({ itemId: item.id, corpo });
      setIgnorado(corpo.acao === 'IGNORAR' ? item.id : null);
      setFocoPos({ itemId: item.id, n: Date.now() });
    } catch (e) {
      setErro(mensagemDoErro(e));
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <Link to="/faturas" className={`${LINK} self-start`}>
        <span aria-hidden="true">‹ </span>
        {T.voltarFaturas}
      </Link>
      {dados && (
        <>
          <h1 ref={titulo} tabIndex={-1} className="text-xl font-semibold">
            {T.titulo(dados.fatura.meioPagamento.nome, formatarCompetenciaCurta(dados.fatura.competencia))}
          </h1>
          <p className="text-sm font-medium">{ROTULO_STATUS_FATURA[dados.fatura.status]}</p>
        </>
      )}
      <EstadoConsulta
        consulta={{ ...consulta, data: dados ? {} : undefined }}
        vazio={{ mensagem: T.semItens }}
      >
        {dados && (
          <>
            <ResumoConferencia conferencia={dados} filtro={efetivo} onFiltro={setFiltro} />
            <FecharFatura conferencia={dados} />
            {erro && <Aviso tom="erro">{erro}</Aviso>}
            {ignorado !== null && (
              <Aviso tom="info">
                <span className="flex flex-wrap items-center gap-3">
                  {T.ignoradoComDesfazer}
                  <button
                    type="button"
                    className={BOTAO_SECUNDARIO}
                    disabled={resolver.isPending}
                    onClick={() => {
                      const item = dados.itens.find((i) => i.id === ignorado);
                      if (item) void agir(item, { acao: 'DESFAZER' });
                    }}
                  >
                    {T.desfazer}
                  </button>
                </span>
              </Aviso>
            )}
            <NaoApareceu
              competencia={dados.fatura.competencia}
              lancamentos={dados.naoApareceram}
              somenteLeitura={somenteLeitura}
              aoEsvaziar={() => titulo.current?.focus()}
            />
            {dados.itens.length === 0 && <p>{T.faturaSemItens}</p>}
            {dados.itens.length > 0 && itensVisiveis.length === 0 && <p>{T.semItens}</p>}
            <ul className="flex flex-col gap-2">
              {itensVisiveis.map((i) => (
                <ItemConferencia
                  key={i.id}
                  faturaId={faturaId}
                  item={i}
                  somenteLeitura={somenteLeitura}
                  ocupado={resolver.isPending}
                  onConfirmar={() => void agir(i, { acao: 'CONFIRMAR' })}
                  onAjustar={() => void agir(i, { acao: 'AJUSTAR', campos: camposDeAjuste(i) })}
                  onIgnorar={() => void agir(i, { acao: 'IGNORAR' })}
                  onCriar={() => abrir({ itemFatura: paraFolha(faturaId, i) })}
                />
              ))}
            </ul>
            {!somenteLeitura && (
              <button
                type="button"
                className={`${BOTAO_SECUNDARIO} self-start`}
                disabled={reprocessar.isPending}
                onClick={() => reprocessar.mutate()}
              >
                {T.reprocessar}
              </button>
            )}
            {reprocessar.isError && <Aviso tom="erro">{mensagemDoErro(reprocessar.error)}</Aviso>}
            {!somenteLeitura && <ExcluirFatura faturaId={faturaId} />}
          </>
        )}
      </EstadoConsulta>
    </section>
  );
}
