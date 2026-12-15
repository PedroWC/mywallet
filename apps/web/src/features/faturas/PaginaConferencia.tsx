import { formatarCompetenciaCurta, type ItemFaturaDto } from '@extrato/shared';
import { useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useFolhaLancamento } from '../../app/provedores';
import { Aviso } from '../../components/Aviso';
import { BOTAO_SECUNDARIO, LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useConferencia, useReprocessar, useResolverItem } from './api';
import { ItemConferencia } from './ItemConferencia';
import { NaoApareceu } from './NaoApareceu';
import { type FiltroStatus, ResumoConferencia } from './ResumoConferencia';
import { ROTULO_STATUS_FATURA } from './rotulos';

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
  const consulta = useConferencia(valido ? faturaId : 0);
  const resolver = useResolverItem(faturaId);
  const reprocessar = useReprocessar(faturaId);
  const { abrir } = useFolhaLancamento();
  const [filtro, setFiltro] = useState<FiltroStatus>('TODOS');
  const [ignorado, setIgnorado] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const foco = (useLocation().state as { focoItem?: number } | null)?.focoItem;
  const carregada = consulta.data !== undefined;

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

  async function agir(item: ItemFaturaDto, corpo: Record<string, unknown>) {
    setErro(null);
    try {
      await resolver.mutateAsync({ itemId: item.id, corpo });
      setIgnorado(corpo.acao === 'IGNORAR' ? item.id : null);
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
          <h1 className="text-xl font-semibold">
            {T.titulo(dados.fatura.meioPagamento.nome, formatarCompetenciaCurta(dados.fatura.competencia))}
          </h1>
          <p className="text-sm font-medium">{ROTULO_STATUS_FATURA[dados.fatura.status]}</p>
        </>
      )}
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.semItens }}>
        {dados && (
          <>
            <ResumoConferencia conferencia={dados} filtro={efetivo} onFiltro={setFiltro} />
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
            />
            <ul className="flex flex-col gap-2">
              {dados.itens
                .filter((i) => efetivo === 'TODOS' || i.status === efetivo)
                .map((i) => (
                  <ItemConferencia
                    key={i.id}
                    faturaId={faturaId}
                    item={i}
                    somenteLeitura={somenteLeitura}
                    ocupado={resolver.isPending}
                    onConfirmar={() => void agir(i, { acao: 'CONFIRMAR' })}
                    onAjustar={() => void agir(i, { acao: 'AJUSTAR', campos: ['VALOR', 'DATA'] })}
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
          </>
        )}
      </EstadoConsulta>
    </section>
  );
}
