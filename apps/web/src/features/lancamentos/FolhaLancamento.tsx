import type { OrigemFolha } from '../../app/provedores';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { Folha } from '../../components/Folha';
import { textos } from '../../lib/textos';
import { FormCriarDoItem } from '../faturas/FormCriarDoItem';
import { usePadroes } from './api';
import { paraDuplicar, paraEdicaoDaFila, paraEstornar } from './duplicar';
import { FormLancamento } from './FormLancamento';

/** S-05: folha inferior modal de lançamento rápido. */
export function FolhaLancamento({
  onFechar,
  origem = null,
}: {
  onFechar(): void;
  /** Item de fatura a transformar em lançamento (HU-20 #2); sem ele, o lançamento rápido. */
  origem?: OrigemFolha | null;
}) {
  const { anunciar } = useAvisos();
  const padroes = usePadroes();
  const estornando = origem && 'estornarDe' in origem ? origem.estornarDe : null;
  const duplicando = origem && 'duplicarDe' in origem ? origem.duplicarDe : estornando;
  const doItem = origem && 'itemFatura' in origem ? origem : null;
  const daFila = origem && 'itemDaFila' in origem ? origem.itemDaFila : null;

  const titulo = doItem
    ? textos.conferencia.criar
    : daFila
      ? textos.fila.tituloEditar
      : estornando
        ? textos.lancamento.estornar
        : duplicando
          ? textos.lancamento.duplicar
          : textos.lancamento.novo;

  return (
    // O provedor devolve o foco (ele conhece a origem); a folha só prende o foco e inertiza o fundo.
    <Folha titulo={titulo} onFechar={onFechar} tamanho="largo" devolverFoco={false}>
      <>
        {doItem ? (
          <FormCriarDoItem
            item={doItem.itemFatura}
            onCriado={() => {
              anunciar(textos.conferencia.criadoConferido);
              onFechar();
              doItem.aoConcluir?.();
            }}
          />
        ) : duplicando && padroes.isError ? (
          <div className="flex flex-col items-start gap-3">
            <Aviso tom="erro">{textos.estado.erro}</Aviso>
            <button type="button" className={BOTAO_PRIMARIO} onClick={() => void padroes.refetch()}>
              {textos.estado.tentarDeNovo}
            </button>
          </div>
        ) : duplicando && !padroes.data ? (
          <p aria-busy="true">{textos.estado.carregando}</p>
        ) : (
          <FormLancamento
            modo="novo"
            inicial={
              daFila
                ? paraEdicaoDaFila(daFila)
                : estornando && padroes.data
                  ? paraEstornar(estornando, padroes.data.hoje)
                  : duplicando && padroes.data
                    ? paraDuplicar(duplicando, padroes.data.hoje)
                    : undefined
            }
            {...(daFila
              ? {
                  itemDaFila: daFila,
                  onItemAtualizado: () => {
                    anunciar(textos.fila.atualizado);
                    onFechar();
                  },
                }
              : {})}
            onParcelado={() => {
              anunciar(textos.parcelas.salvo);
              onFechar();
            }}
            onGuardadoOffline={({ novo }) => {
              anunciar(textos.lancamento.offline.guardado);
              if (!novo) onFechar();
            }}
            onSalvo={(_l, { novo }) => {
              anunciar(textos.lancamento.salvo);
              if (!novo) onFechar();
            }}
          />
        )}
      </>
    </Folha>
  );
}
