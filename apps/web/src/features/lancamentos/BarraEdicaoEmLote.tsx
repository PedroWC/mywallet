import { useId, useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT } from '../../components/classes';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useCategorias, useResponsaveis } from '../cadastros/api';
import { useEtiquetas } from '../etiquetas/api';
import { useEditarEmLote } from './api';

const T = textos.lista;

/** RF-LAN-11 (S-06): categoria e/ou responsável dos lançamentos marcados, tudo ou nada. */
export function BarraEdicaoEmLote({
  ids,
  aoConcluir,
  aoCancelar,
}: {
  ids: number[];
  aoConcluir(): void;
  aoCancelar(): void;
}) {
  const idCategoria = useId();
  const idResponsavel = useId();
  const idEtiquetar = useId();
  const idRemover = useId();
  const etiquetas = useEtiquetas().data?.itens ?? [];
  const categorias = useCategorias(false).data?.itens ?? [];
  const responsaveis = useResponsaveis(false).data?.itens ?? [];
  const editar = useEditarEmLote();
  const { anunciar } = useAvisos();
  const [categoria, setCategoria] = useState('');
  const [responsavel, setResponsavel] = useState('');
  const [etiquetar, setEtiquetar] = useState('');
  const [remover, setRemover] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const alterou = categoria !== '' || responsavel !== '' || etiquetar !== '' || remover !== '';
  const pode = alterou && ids.length > 0 && !editar.isPending;

  async function aplicar() {
    if (!pode) return;
    setErro(null);
    try {
      const r = await editar.mutateAsync({
        ids,
        ...(categoria !== '' ? { categoriaId: Number(categoria) } : {}),
        ...(responsavel !== '' ? { responsavelId: Number(responsavel) } : {}),
        ...(etiquetar !== '' ? { etiquetarComId: Number(etiquetar) } : {}),
        ...(remover !== '' ? { removerEtiquetaId: Number(remover) } : {}),
      });
      anunciar(T.loteAplicado(r.atualizados));
      aoConcluir();
    } catch (e) {
      setErro(mensagemDoErro(e));
    }
  }

  return (
    <section
      aria-label={T.edicaoEmLote}
      className="fixed inset-x-0 bottom-28 z-10 lg:bottom-4 mx-auto flex max-w-3xl flex-col gap-2 border-t border-linha bg-superficie p-3 text-texto"
    >
      {/* Região viva presente desde o início; só recebe texto depois da primeira seleção. */}
      <p role="status" className="min-h-6 font-medium">
        {ids.length > 0 ? T.selecionados(ids.length) : ''}
      </p>
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      <div className="grid grid-cols-2 gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={idCategoria} className="text-sm">
            {T.categoria}
          </label>
          <select
            id={idCategoria}
            value={categoria}
            onChange={(e) => setCategoria(e.target.value)}
            className={CLASSE_SELECT}
          >
            <option value="">{T.manter}</option>
            {categorias.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={idResponsavel} className="text-sm">
            {T.responsavel}
          </label>
          <select
            id={idResponsavel}
            value={responsavel}
            onChange={(e) => setResponsavel(e.target.value)}
            className={CLASSE_SELECT}
          >
            <option value="">{T.manter}</option>
            {responsaveis.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nome}
              </option>
            ))}
          </select>
        </div>
      </div>
      {etiquetas.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {[
            { id: idEtiquetar, rotulo: textos.etiquetas.etiquetarCom, valor: etiquetar, mudar: setEtiquetar },
            { id: idRemover, rotulo: textos.etiquetas.removerEtiqueta, valor: remover, mudar: setRemover },
          ].map((c) => (
            <div key={c.id} className="flex flex-col gap-1">
              <label htmlFor={c.id} className="text-sm">
                {c.rotulo}
              </label>
              <select
                id={c.id}
                value={c.valor}
                onChange={(e) => c.mudar(e.target.value)}
                className={CLASSE_SELECT}
              >
                <option value="">{T.manter}</option>
                {etiquetas.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nome}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" className={BOTAO_PRIMARIO} aria-disabled={!pode} onClick={() => void aplicar()}>
          {T.aplicar}
        </button>
        <button type="button" className={BOTAO_SECUNDARIO} onClick={aoCancelar}>
          {T.cancelar}
        </button>
      </div>
    </section>
  );
}
