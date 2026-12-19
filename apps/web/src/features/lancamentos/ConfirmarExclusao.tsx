import { ConfirmarAcao } from '../../components/ConfirmarAcao';
import { ErroApi } from '../../lib/api';
import { textos } from '../../lib/textos';
import { useExcluirLancamento } from './api';

const T = textos.lista;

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
  return (
    <ConfirmarAcao
      texto={T.confirmarExclusao}
      rotuloConfirmar={T.confirmar}
      rotuloCancelar={T.cancelar}
      onCancelar={onCancelar}
      onConfirmar={async (segundoPasso) => {
        try {
          await excluir.mutateAsync({ id, confirmarConferido: segundoPasso });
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
