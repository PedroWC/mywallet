import type { UseQueryResult } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { type Recurso, useAlterarAtivo, useExcluir } from './api';
import type { PropsForm } from './tipos';

export const BOTAO_SECUNDARIO =
  'min-h-11 rounded-md border border-slate-500 px-4 text-base font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed disabled:opacity-60';
export const CLASSE_SELECT =
  'min-h-11 rounded-md border border-slate-400 bg-white px-3 text-base text-slate-900 dark:bg-slate-900 dark:text-slate-100';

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
  const [excluindo, setExcluindo] = useState<{ id: number; mensagem: string | null; emUso: boolean } | null>(
    null,
  );
  const [mensagem, setMensagem] = useState<string | null>(null);
  const excluir = useExcluir(recurso);
  const alterarAtivo = useAlterarAtivo(recurso);
  const itens = consulta.data?.itens ?? [];
  const ativos = itens.filter((i) => i.ativo);
  const inativos = itens.filter((i) => !i.ativo);

  async function confirmarExclusao(id: number) {
    try {
      await excluir.mutateAsync(id);
      setExcluindo(null);
    } catch (e) {
      setExcluindo({
        id,
        mensagem: mensagemDoErro(e),
        emUso: e instanceof ErroApi && e.code === 'CADASTRO_EM_USO',
      });
    }
  }

  async function mudarAtivo(id: number, ativo: boolean) {
    setMensagem(null);
    try {
      await alterarAtivo.mutateAsync({ id, ativo });
      setExcluindo(null);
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
    const emConfirmacao = excluindo?.id === item.id ? excluindo : null;
    return (
      <>
        <div className="flex min-h-11 flex-wrap items-center gap-2">
          <span id={idNome} className="font-medium">
            {item.nome}
          </span>
          {item.titular && (
            <span className="rounded border border-slate-500 px-2 text-sm">{textos.cadastros.titular}</span>
          )}
          {!item.ativo && (
            <span className="rounded border border-slate-500 px-2 text-sm">{textos.cadastros.inativo}</span>
          )}
          {detalhe && <span className="text-sm text-slate-600 dark:text-slate-300">{detalhe}</span>}
        </div>
        {emConfirmacao ? (
          <div className="flex flex-col gap-2 pb-2">
            <p>{textos.cadastros.confirmarExclusao(item.nome)}</p>
            {emConfirmacao.mensagem && (
              <div className="flex flex-col items-start gap-2">
                <Aviso tom="erro">{emConfirmacao.mensagem}</Aviso>
                {emConfirmacao.emUso && item.ativo && (
                  <button
                    type="button"
                    className={BOTAO_PRIMARIO}
                    disabled={alterarAtivo.isPending}
                    onClick={() => void mudarAtivo(item.id, false)}
                  >
                    {textos.cadastros.inativar}
                  </button>
                )}
              </div>
            )}
            <div className="flex gap-2">
              {!emConfirmacao.emUso && (
                <button
                  type="button"
                  className={BOTAO_PRIMARIO}
                  disabled={excluir.isPending}
                  onClick={() => void confirmarExclusao(item.id)}
                >
                  {textos.cadastros.confirmar}
                </button>
              )}
              <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setExcluindo(null)}>
                {textos.cadastros.cancelar}
              </button>
            </div>
          </div>
        ) : (
          !item.titular && (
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
                onClick={() => setExcluindo({ id: item.id, mensagem: null, emUso: false })}
              >
                {textos.cadastros.excluir}
              </button>
            </div>
          )
        )}
      </>
    );
  }

  const lista = (xs: T[]) => (
    <ul className="divide-y divide-slate-300 dark:divide-slate-700">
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
          <h2 id={`inativos-${recurso}`} className="text-lg font-semibold">
            {textos.cadastros.inativos}
          </h2>
          {lista(inativos)}
        </section>
      )}
    </div>
  );
}
