import type { UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { ConfirmarAcao } from '../../components/ConfirmarAcao';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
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
  resumo?(item: T): string | null;
  Formulario(props: PropsForm<T>): ReactNode;
}

type Edicao = { id: number | null } | null;

export function ListaCadastro<T extends ItemBase>({
  recurso,
  consulta,
  vazio,
  resumo,
  Formulario,
}: Props<T>) {
  const [edicao, setEdicao] = useState<Edicao>(null);
  const [excluindo, setExcluindo] = useState<number | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const excluir = useExcluir(recurso);
  const alterarAtivo = useAlterarAtivo(recurso);
  const itens = consulta.data?.itens ?? [];
  const ativos = itens.filter((i) => i.ativo);
  const inativos = itens.filter((i) => !i.ativo);

  async function mudarAtivo(id: number, ativo: boolean) {
    setMensagem(null);
    try {
      await alterarAtivo.mutateAsync({ id, ativo });
    } catch (e) {
      setMensagem(mensagemDoErro(e));
    }
  }

  const botaoAdicionar = (
    <button type="button" className={BOTAO_PRIMARIO} onClick={() => setEdicao({ id: null })}>
      {textos.cadastros.adicionar}
    </button>
  );

  function linha(item: T) {
    if (edicao?.id === item.id) {
      return <Formulario item={item} aoConcluir={() => setEdicao(null)} />;
    }
    const idNome = `${recurso}-${item.id}-nome`;
    const detalhe = resumo?.(item);
    const emConfirmacao = excluindo === item.id;
    return (
      <>
        <div className="flex min-h-11 flex-wrap items-center gap-2">
          <span id={idNome} className="font-medium">
            {item.nome}
          </span>
          {item.titular && (
            <span className="rounded-full border border-linha px-2 text-sm text-texto-2">
              {textos.cadastros.titular}
            </span>
          )}
          {!item.ativo && (
            <span className="rounded-full border border-linha px-2 text-sm text-texto-2">
              {textos.cadastros.inativo}
            </span>
          )}
          {detalhe && <span className="text-sm text-texto-2">{detalhe}</span>}
        </div>
        {emConfirmacao ? (
          <ConfirmarAcao
            texto={textos.cadastros.confirmarExclusao(item.nome)}
            rotuloConfirmar={textos.cadastros.confirmar}
            rotuloCancelar={textos.cadastros.cancelar}
            onCancelar={() => setExcluindo(null)}
            onConfirmar={async (inativar) => {
              // Segundo passo: o cadastro está em uso e não pode ser excluído; o usuário escolheu inativar.
              if (inativar) {
                await alterarAtivo.mutateAsync({ id: item.id, ativo: false });
                setExcluindo(null);
                return undefined;
              }
              try {
                await excluir.mutateAsync(item.id);
                setExcluindo(null);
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
        ) : item.titular ? (
          // S-19: o titular só pode ser renomeado (sem Excluir nem Inativar).
          <div className="flex flex-wrap gap-2 pb-2">
            <button
              type="button"
              className={BOTAO_SECUNDARIO}
              aria-describedby={idNome}
              onClick={() => setEdicao({ id: item.id })}
            >
              {textos.cadastros.editar}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 pb-2">
            {item.ativo && (
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                aria-describedby={idNome}
                onClick={() => setEdicao({ id: item.id })}
              >
                {textos.cadastros.editar}
              </button>
            )}
            {item.ativo ? (
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                aria-describedby={idNome}
                onClick={() => void mudarAtivo(item.id, false)}
              >
                {textos.cadastros.inativar}
              </button>
            ) : (
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                aria-describedby={idNome}
                onClick={() => void mudarAtivo(item.id, true)}
              >
                {textos.cadastros.reativar}
              </button>
            )}
            <button
              type="button"
              className={BOTAO_SECUNDARIO}
              aria-describedby={idNome}
              onClick={() => setExcluindo(item.id)}
            >
              {textos.cadastros.excluir}
            </button>
          </div>
        )}
      </>
    );
  }

  const lista = (xs: T[]) => (
    <ul className="divide-y divide-linha">
      {xs.map((i) => (
        <li key={i.id}>{linha(i)}</li>
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-4">
      {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: vazio, acao: edicao ? null : botaoAdicionar }}>
        {ativos.length > 0 && lista(ativos)}
        {!edicao && <div>{botaoAdicionar}</div>}
      </EstadoConsulta>
      {edicao?.id === null && <Formulario item={null} aoConcluir={() => setEdicao(null)} />}
      {inativos.length > 0 && (
        <section aria-labelledby={`inativos-${recurso}`}>
          <h2 id={`inativos-${recurso}`} className="text-xl font-bold">
            {textos.cadastros.inativos}
          </h2>
          {lista(inativos)}
        </section>
      )}
    </div>
  );
}
