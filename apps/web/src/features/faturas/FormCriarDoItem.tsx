import { formatarBRL } from '@extrato/shared';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';
import type { ItemFaturaParaFolha } from '../../app/provedores';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT } from '../../components/classes';
import { mensagemDoErro } from '../../lib/erros';
import { formatarData } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useCategorias, useResponsaveis } from '../cadastros/api';
import { useResolverItem } from './api';

const T = textos.lancamento;
const TC = textos.conferencia;

/**
 * Formulário da folha S-05 aberta a partir de um item da fatura (HU-20 #2): valor e data
 * vêm do item (somente leitura); meio e competência, da fatura. Grava com o vínculo numa transação.
 */
export function FormCriarDoItem({ item, onCriado }: { item: ItemFaturaParaFolha; onCriado(): void }) {
  const consultaResponsaveis = useResponsaveis(false);
  const consultaCategorias = useCategorias(false);
  const responsaveis = consultaResponsaveis.data?.itens ?? [];
  const categorias = consultaCategorias.data?.itens ?? [];
  const carregando = consultaResponsaveis.isPending || consultaCategorias.isPending;
  const falhou = consultaResponsaveis.isError || consultaCategorias.isError;
  const resolver = useResolverItem(item.faturaId);
  const [estabelecimento, setEstabelecimento] = useState(item.descricao);
  const [responsavelEscolhido, setResponsavelEscolhido] = useState<string | null>(null);
  const [categoria, setCategoria] = useState('');
  const [observacao, setObservacao] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [erroEstabelecimento, setErroEstabelecimento] = useState<string | undefined>();
  const refEstabelecimento = useRef<HTMLInputElement>(null);
  const idQuem = useId();
  const idCategoria = useId();
  const idObservacao = useId();
  const enviando = useRef(false);

  useEffect(() => {
    refEstabelecimento.current?.focus();
  }, []);

  const padrao = responsaveis.find((r) => r.titular) ?? responsaveis[0];
  const responsavel = responsavelEscolhido ?? (padrao ? String(padrao.id) : '');

  async function salvar(e: FormEvent) {
    e.preventDefault();
    if (enviando.current) return;
    if (estabelecimento.trim() === '') {
      setErroEstabelecimento(T.estabelecimentoObrigatorio);
      refEstabelecimento.current?.focus();
      return;
    }
    enviando.current = true;
    setErro(null);
    try {
      await resolver.mutateAsync({
        itemId: item.itemId,
        corpo: {
          acao: 'CRIAR_LANCAMENTO',
          responsavelId: Number(responsavel),
          categoriaId: categoria === '' ? null : Number(categoria),
          estabelecimento: estabelecimento.trim(),
          observacao: observacao.trim() === '' ? null : observacao.trim(),
        },
      });
      onCriado();
    } catch (err) {
      setErro(mensagemDoErro(err));
    } finally {
      enviando.current = false;
    }
  }

  return (
    <form onSubmit={(e) => void salvar(e)} noValidate className="flex flex-col gap-3">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt>{T.valor}</dt>
        <dd className="font-medium">{formatarBRL(Math.abs(item.valor))}</dd>
        <dt>{T.data}</dt>
        <dd className="font-medium">{formatarData(item.data)}</dd>
        {item.tipo === 'ESTORNO' && (
          <>
            <dt>{T.tipo}</dt>
            <dd className="font-medium">{T.tipos.ESTORNO}</dd>
          </>
        )}
      </dl>
      <p className="text-sm text-slate-600 dark:text-slate-300">{TC.meioCompetenciaDaFatura}</p>
      <CampoTexto
        ref={refEstabelecimento}
        rotulo={T.estabelecimento}
        value={estabelecimento}
        erro={erroEstabelecimento}
        maxLength={200}
        onChange={(e) => {
          setEstabelecimento(e.target.value);
          setErroEstabelecimento(undefined);
        }}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={idQuem} className="text-sm font-medium">
          {T.quem}
        </label>
        <select
          id={idQuem}
          className={CLASSE_SELECT}
          value={responsavel}
          onChange={(e) => setResponsavelEscolhido(e.target.value)}
        >
          {responsaveis.map((r) => (
            <option key={r.id} value={r.id}>
              {r.nome}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={idCategoria} className="text-sm font-medium">
          {T.categoria}
        </label>
        <select
          id={idCategoria}
          className={CLASSE_SELECT}
          value={categoria}
          onChange={(e) => setCategoria(e.target.value)}
        >
          <option value="">{T.semCategoria}</option>
          {/* 50/30/20 desligado ou não: só o nome (D-03, RN-ORC-01). */}
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={idObservacao} className="text-sm font-medium">
          {T.observacao}
        </label>
        <textarea
          id={idObservacao}
          rows={2}
          maxLength={500}
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          className="rounded-md border border-slate-500 dark:border-slate-400 bg-white px-3 py-2 text-base text-slate-900 dark:bg-slate-900 dark:text-slate-100"
        />
      </div>
      {carregando && !falhou && <p role="status">{TC.carregandoCadastros}</p>}
      {falhou && (
        <div className="flex flex-col items-start gap-2">
          <Aviso tom="erro">{textos.estado.erro}</Aviso>
          <button
            type="button"
            className={BOTAO_SECUNDARIO}
            onClick={() => {
              void consultaResponsaveis.refetch();
              void consultaCategorias.refetch();
            }}
          >
            {textos.estado.tentarDeNovo}
          </button>
        </div>
      )}
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      <button
        type="submit"
        className={BOTAO_PRIMARIO}
        disabled={resolver.isPending || responsavel === '' || carregando}
      >
        {T.salvar}
      </button>
    </form>
  );
}
