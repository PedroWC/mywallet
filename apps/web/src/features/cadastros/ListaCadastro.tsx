import type { UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useEffect, useId, useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { ConfirmarAcao } from '../../components/ConfirmarAcao';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { Folha } from '../../components/Folha';
import type { NomeIcone } from '../../components/Icone';
import { GrupoDeLista, LinhaDeLista } from '../../components/LinhaDeLista';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { type Recurso, useAlterarAtivo, useExcluir } from './api';
import type { PropsForm } from './tipos';

interface ItemBase {
  id: number;
  nome: string;
  ativo: boolean;
  titular?: boolean;
}

interface Props<T extends ItemBase> {
  recurso: Recurso;
  consulta: UseQueryResult<{ itens: T[] }>;
  vazio: string;
  /** Segunda linha de cada item. */
  resumo?(item: T): string | null;
  /** Ícone da linha; sem ele, a linha mostra a inicial do nome. */
  icone?(item: T): NomeIcone;
  /** Agrupa os ativos em seções (rótulo e ordem); sem isto, um grupo só. */
  agrupar?: { rotulo(item: T): string; ordem: string[] };
  rotuloNovo: string;
  tituloNovo: string;
  tituloEditar(nome: string): string;
  Formulario(props: PropsForm<T>): ReactNode;
}

/** `criado`: recém-criado que ficou incompleto; vale enquanto a lista recarregada não o trouxer. */
type Aberta<T> = { modo: 'novo' } | { modo: 'item'; id: number; criado?: T };

export function ListaCadastro<T extends ItemBase>({
  recurso,
  consulta,
  vazio,
  resumo,
  icone,
  agrupar,
  rotuloNovo,
  tituloNovo,
  tituloEditar,
  Formulario,
}: Props<T>) {
  const { anunciar } = useAvisos();
  const idForm = useId();
  const [aberta, setAberta] = useState<Aberta<T> | null>(null);
  const [pendente, setPendente] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [mostrarInativos, setMostrarInativos] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const excluir = useExcluir(recurso);
  const alterarAtivo = useAlterarAtivo(recurso);
  const itens = consulta.data?.itens ?? [];
  const ativos = itens.filter((i) => i.ativo);
  const inativos = itens.filter((i) => !i.ativo);
  const selecionado =
    aberta?.modo === 'item' ? (itens.find((i) => i.id === aberta.id) ?? aberta.criado ?? null) : null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: reinicia o estado da folha a cada item aberto
  useEffect(() => {
    setExcluindo(false);
    setPendente(false);
  }, [aberta]);

  function fechar() {
    setAberta(null);
  }

  async function mudarAtivo(item: T, ativo: boolean) {
    setMensagem(null);
    try {
      await alterarAtivo.mutateAsync({ id: item.id, ativo });
      fechar();
      anunciar(ativo ? textos.cadastros.reativado(item.nome) : textos.cadastros.inativado(item.nome), {
        acao: {
          rotulo: textos.cadastros.desfazer,
          aoClicar: () => {
            void alterarAtivo.mutateAsync({ id: item.id, ativo: !ativo }).catch((e: unknown) => {
              setMensagem(mensagemDoErro(e));
            });
          },
        },
      });
    } catch (e) {
      setMensagem(mensagemDoErro(e));
    }
  }

  const botaoNovo = (
    <button
      type="button"
      className={BOTAO_PRIMARIO}
      aria-label={rotuloNovo}
      onClick={() => setAberta({ modo: 'novo' })}
    >
      {textos.cadastros.novo}
    </button>
  );

  function linha(item: T) {
    const detalhe = resumo?.(item) ?? undefined;
    const marcas = [
      item.titular ? textos.cadastros.titular : null,
      !item.ativo ? textos.cadastros.inativo : null,
    ]
      .filter(Boolean)
      .join(' · ');
    return (
      <LinhaDeLista
        key={item.id}
        titulo={item.nome}
        subtitulo={detalhe}
        {...(icone ? { icone: icone(item) } : { inicial: item.nome.trim().charAt(0).toUpperCase() })}
        direita={marcas || undefined}
        onClick={() => setAberta({ modo: 'item', id: item.id })}
      />
    );
  }

  function ativosAgrupados() {
    if (!agrupar) return <GrupoDeLista>{ativos.map(linha)}</GrupoDeLista>;
    return agrupar.ordem.map((rotulo) => {
      const doGrupo = ativos.filter((i) => agrupar.rotulo(i) === rotulo);
      return doGrupo.length > 0 ? (
        <GrupoDeLista key={rotulo} titulo={rotulo}>
          {doGrupo.map(linha)}
        </GrupoDeLista>
      ) : null;
    });
  }

  function conteudoDaFolha() {
    if (aberta?.modo === 'novo') {
      // Mesma estrutura da edição: ao passar para ela com a folha aberta, o formulário mantém o que foi digitado.
      return (
        <div className="flex flex-col gap-4">
          <Formulario
            item={null}
            aoConcluir={concluir}
            aoCriarIncompleto={editarCriado}
            idForm={idForm}
            aoPendente={setPendente}
          />
        </div>
      );
    }
    const item = selecionado;
    if (!item) return null;
    return (
      <div className="flex flex-col gap-4">
        {item.ativo ? (
          <Formulario
            item={item}
            aoConcluir={concluir}
            aoCriarIncompleto={editarCriado}
            idForm={idForm}
            aoPendente={setPendente}
          />
        ) : (
          <Aviso tom="info">{textos.cadastros.inativoExplicacao}</Aviso>
        )}
        {item.titular ? (
          <Aviso tom="info">{textos.cadastros.titularExplicacao}</Aviso>
        ) : excluindo ? (
          <ConfirmarAcao
            texto={textos.cadastros.confirmarExclusao(item.nome)}
            rotuloConfirmar={textos.cadastros.confirmar}
            rotuloCancelar={textos.cadastros.cancelar}
            onCancelar={() => setExcluindo(false)}
            onConfirmar={async (inativar) => {
              // Segundo passo: o cadastro está em uso e não pode ser excluído; o usuário escolheu inativar.
              if (inativar) {
                await mudarAtivo(item, false);
                return undefined;
              }
              try {
                await excluir.mutateAsync(item.id);
                fechar();
                anunciar(textos.cadastros.excluido(item.nome));
                return undefined;
              } catch (e) {
                if (e instanceof ErroApi && e.code === 'CADASTRO_EM_USO' && item.ativo) {
                  return {
                    segundoPasso: { texto: mensagemDoErro(e), rotuloConfirmar: textos.cadastros.inativar },
                  };
                }
                throw e;
              }
            }}
          />
        ) : (
          <section
            aria-labelledby={`${idForm}-outras`}
            className="flex flex-col gap-2 border-t border-linha pt-3"
          >
            <h3 id={`${idForm}-outras`} className="text-sm font-semibold text-texto-2">
              {textos.cadastros.outrasAcoes}
            </h3>
            <div className="flex flex-wrap gap-2">
              {item.ativo ? (
                <button
                  type="button"
                  className={BOTAO_SECUNDARIO}
                  onClick={() => void mudarAtivo(item, false)}
                >
                  {textos.cadastros.inativar}
                </button>
              ) : (
                <button
                  type="button"
                  className={BOTAO_SECUNDARIO}
                  onClick={() => void mudarAtivo(item, true)}
                >
                  {textos.cadastros.reativar}
                </button>
              )}
              <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setExcluindo(true)}>
                {textos.cadastros.excluir}
              </button>
            </div>
          </section>
        )}
      </div>
    );
  }

  function editarCriado(criado: T) {
    setAberta({ modo: 'item', id: criado.id, criado });
  }

  function concluir() {
    fechar();
    anunciar(textos.cadastros.salvo);
  }

  const titulo = aberta?.modo === 'novo' ? tituloNovo : selecionado ? tituloEditar(selecionado.nome) : '';
  const comFormulario = aberta?.modo === 'novo' || (selecionado?.ativo ?? false);

  return (
    <div className="flex flex-col gap-4">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: vazio, acao: botaoNovo }}>
        <div className="flex justify-end">{botaoNovo}</div>
        {ativos.length > 0 ? ativosAgrupados() : <p className="text-texto-2">{vazio}</p>}
        {inativos.length > 0 && (
          <section className="flex flex-col gap-2">
            <button
              type="button"
              aria-expanded={mostrarInativos}
              onClick={() => setMostrarInativos((v) => !v)}
              className="flex min-h-11 items-center justify-between rounded-xl px-1 text-sm font-semibold text-texto-2"
            >
              {textos.cadastros.inativosContagem(inativos.length)}
              <span aria-hidden="true">{mostrarInativos ? '−' : '+'}</span>
            </button>
            {mostrarInativos && <GrupoDeLista>{inativos.map(linha)}</GrupoDeLista>}
          </section>
        )}
      </EstadoConsulta>
      {aberta && (aberta.modo === 'novo' || selecionado) && (
        <Folha
          titulo={titulo}
          onFechar={fechar}
          rodape={
            comFormulario ? (
              <>
                <button type="button" className={BOTAO_SECUNDARIO} onClick={fechar}>
                  {textos.cadastros.cancelar}
                </button>
                <button type="submit" form={idForm} className={BOTAO_PRIMARIO} disabled={pendente}>
                  {textos.cadastros.salvar}
                </button>
              </>
            ) : undefined
          }
        >
          {conteudoDaFolha()}
        </Folha>
      )}
    </div>
  );
}
