import { type FormEvent, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { CampoTexto } from '../../components/CampoTexto';
import { ConfirmarAcao } from '../../components/ConfirmarAcao';
import { BOTAO_FANTASMA, BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Valor } from '../../components/Valor';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useCriarEtiqueta, useEtiquetas, useExcluirEtiqueta, useRenomearEtiqueta } from './api';

const T = textos.etiquetas;

/** #8 (RN-ETQ-01..05): cadastro de etiquetas e o total de cada evento. */
export function PaginaEtiquetas() {
  const consulta = useEtiquetas();
  const criar = useCriarEtiqueta();
  const renomear = useRenomearEtiqueta();
  const excluir = useExcluirEtiqueta();
  const campoNome = useRef<HTMLInputElement>(null);
  const [nome, setNome] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState<number | null>(null);
  const [novoNome, setNovoNome] = useState('');
  const [excluindo, setExcluindo] = useState<number | null>(null);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (nome.trim() === '' || criar.isPending) return;
    setErro(null);
    try {
      await criar.mutateAsync({ nome: nome.trim() });
      setNome('');
    } catch (x) {
      setErro(mensagemDoErro(x));
    }
  }

  async function salvarNome(id: number) {
    setErro(null);
    try {
      await renomear.mutateAsync({ id, nome: novoNome.trim() });
      setEditando(null);
    } catch (x) {
      setErro(mensagemDoErro(x));
    }
  }

  return (
    <section className="flex flex-col gap-4">
      <CabecalhoSubpagina titulo={T.titulo} voltarPara="/mais" rotuloVoltar={textos.paginas.mais} />
      <p className="text-sm text-texto-2">{T.ajuda}</p>
      <form onSubmit={(e) => void enviar(e)} className="flex items-end gap-2">
        <div className="flex-1">
          <CampoTexto
            ref={campoNome}
            rotulo={T.nova}
            value={nome}
            maxLength={40}
            onChange={(e) => setNome(e.target.value)}
          />
        </div>
        <button
          type="submit"
          className={BOTAO_PRIMARIO}
          aria-disabled={nome.trim() === '' || criar.isPending}
        >
          {T.criar}
        </button>
      </form>
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      <EstadoConsulta
        consulta={consulta}
        vazio={{
          mensagem: T.vazio,
          acao: (
            <button type="button" className={BOTAO_PRIMARIO} onClick={() => campoNome.current?.focus()}>
              {T.criarPrimeira}
            </button>
          ),
        }}
      >
        <ul className="flex flex-col divide-y divide-linha">
          {(consulta.data?.itens ?? []).map((e) => (
            <li key={e.id} className="flex flex-col gap-2 py-3">
              {editando === e.id ? (
                <div className="flex items-end gap-2">
                  <div className="flex-1">
                    <CampoTexto
                      rotulo={T.renomear(e.nome)}
                      value={novoNome}
                      maxLength={40}
                      onChange={(ev) => setNovoNome(ev.target.value)}
                    />
                  </div>
                  <button type="button" className={BOTAO_PRIMARIO} onClick={() => void salvarNome(e.id)}>
                    {T.salvar}
                  </button>
                  <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setEditando(null)}>
                    {T.cancelar}
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <Link
                      to={`/lancamentos?etiquetaId=${e.id}`}
                      className="font-medium underline focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      {e.nome}
                    </Link>
                    <p className="text-sm text-texto-2">{T.quantidade(e.quantidade)}</p>
                  </div>
                  <Valor centavos={e.total} tom="neutro" />
                  <div className="flex gap-1">
                    <button
                      type="button"
                      className={BOTAO_FANTASMA}
                      aria-label={T.renomear(e.nome)}
                      onClick={() => {
                        setEditando(e.id);
                        setNovoNome(e.nome);
                      }}
                    >
                      {T.renomearBotao}
                    </button>
                    <button
                      type="button"
                      className={BOTAO_FANTASMA}
                      aria-label={T.excluir(e.nome)}
                      onClick={() => setExcluindo(e.id)}
                    >
                      {T.excluirBotao}
                    </button>
                  </div>
                </div>
              )}
              {excluindo === e.id && (
                <ConfirmarAcao
                  texto={T.confirmarExclusao(e.nome)}
                  impacto={T.impactoExclusao}
                  rotuloConfirmar={T.excluirBotao}
                  rotuloCancelar={T.cancelar}
                  onCancelar={() => setExcluindo(null)}
                  onConfirmar={async () => {
                    await excluir.mutateAsync({ id: e.id });
                    setExcluindo(null);
                    return undefined;
                  }}
                />
              )}
            </li>
          ))}
        </ul>
      </EstadoConsulta>
    </section>
  );
}
