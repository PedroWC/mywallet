import type { LancamentoDto } from '@extrato/shared';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT } from '../../components/classes';
import { mensagemDoErro } from '../../lib/erros';
import { formatarData } from '../../lib/formatadores';
import { useFormatarBRL } from '../../lib/modo-discreto';
import { textos } from '../../lib/textos';
import { useCategorias } from '../cadastros/api';
import { useClassificarLancamento, useLancamentos } from './api';

const T = textos.pendentes;

function Item({
  l,
  categorias,
  aoClassificar,
}: {
  l: LancamentoDto;
  categorias: { id: number; nome: string }[];
  aoClassificar(id: number): void;
}) {
  const formatarBRL = useFormatarBRL();
  const classificar = useClassificarLancamento();
  const { anunciar } = useAvisos();
  const [categoriaId, setCategoriaId] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const idSelect = `pend-cat-${l.id}`;

  async function enviar(escolhida: number = Number(categoriaId)) {
    setErro(null);
    try {
      await classificar.mutateAsync({ id: l.id, categoriaId: escolhida });
      aoClassificar(l.id);
      anunciar(T.classificado);
    } catch (e) {
      setErro(mensagemDoErro(e));
    }
  }

  return (
    <li className="flex flex-col gap-2 py-3">
      <span>{`${formatarData(l.data)} · ${l.estabelecimento} · ${formatarBRL(l.valor)}`}</span>
      <fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
        <legend className="sr-only">{T.atalhos}</legend>
        {categorias.slice(0, 4).map((c) => (
          <button
            key={c.id}
            type="button"
            className={`${BOTAO_SECUNDARIO} min-h-11`}
            aria-label={T.classificarComo(l.estabelecimento, c.nome)}
            disabled={classificar.isPending}
            onClick={() => void enviar(c.id)}
          >
            {c.nome}
          </button>
        ))}
      </fieldset>
      <div className="flex items-center gap-2">
        <label htmlFor={idSelect} className="sr-only">
          {T.categoriaDe(l.estabelecimento)}
        </label>
        <select
          id={idSelect}
          className={`${CLASSE_SELECT} flex-1`}
          value={categoriaId}
          onChange={(e) => setCategoriaId(e.target.value)}
        >
          <option value="">{T.escolha}</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={BOTAO_PRIMARIO}
          disabled={categoriaId === '' || classificar.isPending}
          onClick={() => void enviar()}
        >
          {T.classificar}
        </button>
      </div>
      {erro && <Aviso tom="erro">{erro}</Aviso>}
    </li>
  );
}

/** RF-LAN-14: todos os lançamentos sem categoria, de qualquer mês, para classificar um a um. */
export function PaginaPendentes() {
  const consulta = useLancamentos({ semCategoria: true });
  const cats = useCategorias(false);
  const categorias = (cats.data?.itens ?? []).filter((c) => c.ativo);
  const itens = consulta.data?.pages.flatMap((p) => p.itens) ?? [];
  const titulo = useRef<HTMLHeadingElement>(null);
  // `alvo` -1 = título; `removido` = item classificado, que sai da lista no próximo refetch.
  const [foco, setFoco] = useState<{ alvo: number; removido: number } | null>(null);

  // Ao classificar, o item sai da lista: o foco vai ao próximo (ou anterior) ou ao título.
  function aoClassificar(id: number) {
    const i = itens.findIndex((x) => x.id === id);
    const vizinho = itens[i + 1] ?? itens[i - 1];
    setFoco({ alvo: vizinho?.id ?? -1, removido: id });
  }
  useEffect(() => {
    if (foco === null) return;
    // A lista ainda não refletiu a classificação: espera o próximo render.
    if (itens.some((x) => x.id === foco.removido)) return;
    if (foco.alvo === -1) {
      // Lista vazia: foco no título. Ainda com itens (outro apareceu): descarta o pedido.
      if (itens.length === 0) titulo.current?.focus();
    } else if (itens.some((x) => x.id === foco.alvo)) {
      document.getElementById(`pend-cat-${foco.alvo}`)?.focus();
    }
    setFoco(null);
  }, [foco, itens]);

  return (
    <section className="flex flex-col gap-3">
      <h1 ref={titulo} tabIndex={-1} className="text-xl font-semibold">
        {T.titulo}
      </h1>
      {cats.isError && <Aviso tom="erro">{textos.estado.erro}</Aviso>}
      {consulta.isPending ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          <span className="sr-only">{textos.estado.carregando}</span>
          <div aria-hidden="true" className="h-12 animate-pulse rounded-md bg-linha" />
          <div aria-hidden="true" className="h-12 animate-pulse rounded-md bg-linha" />
        </div>
      ) : consulta.isError ? (
        <div className="flex flex-col items-start gap-3">
          <Aviso tom="erro">{textos.estado.erro}</Aviso>
          <button type="button" className={BOTAO_PRIMARIO} onClick={() => void consulta.refetch()}>
            {textos.estado.tentarDeNovo}
          </button>
        </div>
      ) : itens.length === 0 ? (
        <div className="flex flex-col items-start gap-2">
          <p className="font-medium">{T.tudoEmDia}</p>
          <p>{T.vazio}</p>
          <Link to="/lancamentos" className={BOTAO_SECUNDARIO}>
            {T.verLancamentos}
          </Link>
        </div>
      ) : (
        <>
          <ul className="divide-y divide-linha">
            {itens.map((l) => (
              <Item key={l.id} l={l} categorias={categorias} aoClassificar={aoClassificar} />
            ))}
          </ul>
          {consulta.hasNextPage && (
            <button
              type="button"
              className={BOTAO_SECUNDARIO}
              disabled={consulta.isFetchingNextPage}
              onClick={() => void consulta.fetchNextPage()}
            >
              {textos.lista.carregarMais}
            </button>
          )}
        </>
      )}
    </section>
  );
}
