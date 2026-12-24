import { useAvisos } from '../../components/Avisos';
import { ConfirmarAcao } from '../../components/ConfirmarAcao';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useExcluirLancamento, useRestaurarLancamento } from './api';

const T = textos.lista;

/**
 * "Excluído. Desfazer" (HU-11 #5, RN-LAN-13). O aviso vive fora da página: sobrevive à volta do detalhe e à
 * troca de mês. Falha definitiva só explica; a que pode passar (rede, servidor) mantém o botão.
 */
function useAvisoDeExclusao() {
  const { anunciar } = useAvisos();
  const restaurar = useRestaurarLancamento();
  return (id: number) => {
    const acao = { rotulo: T.desfazer, aoClicar: () => void desfazer() };
    async function desfazer() {
      try {
        await restaurar.mutateAsync(id);
        anunciar(T.restaurado);
      } catch (e) {
        const status = e instanceof ErroApi ? e.status : 0;
        if (status === 409) anunciar(T.semVolta, { tom: 'erro' });
        else if (status === 404 || status === 422) anunciar(mensagemDoErro(e), { tom: 'erro' });
        else anunciar(T.falhaAoDesfazer(mensagemDoErro(e)), { tom: 'erro', acao });
      }
    }
    anunciar(T.excluido, { acao });
  };
}

/** Confirmação inline de exclusão (HU-11 #4); lançamento conferido pede segunda confirmação (RN-LAN). */
export function ConfirmarExclusao({
  id,
  onExcluido,
  onCancelar,
}: {
  id: number;
  onExcluido(): void;
  onCancelar(): void;
}) {
  const excluir = useExcluirLancamento();
  const avisarExclusao = useAvisoDeExclusao();
  return (
    <ConfirmarAcao
      texto={T.confirmarExclusao}
      rotuloConfirmar={T.confirmar}
      rotuloCancelar={T.cancelar}
      onCancelar={onCancelar}
      onConfirmar={async (segundoPasso) => {
        try {
          await excluir.mutateAsync({ id, confirmarConferido: segundoPasso });
          avisarExclusao(id);
          onExcluido();
          return undefined;
        } catch (e) {
          if (e instanceof ErroApi && e.code === 'CONFIRMACAO_CONFERIDO_NECESSARIA') {
            return { segundoPasso: { texto: e.detail, rotuloConfirmar: T.confirmarConferido } };
          }
          throw e;
        }
      }}
    />
  );
}
