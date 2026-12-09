import type { MapeamentoPlanilha, PreviaPlanilhaDto } from '@extrato/shared';
import { useEffect, useRef } from 'react';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, CLASSE_SELECT } from '../../components/classes';
import { textos } from '../../lib/textos';
import { useMeios, useResponsaveis } from '../cadastros/api';

const T = textos.importacao;

export interface EscolhaProprietario {
  meio: string;
  quem: string;
  ignorar: boolean;
}
export interface EstadoMapeamento {
  escolhas: Record<string, EscolhaProprietario>;
  palavrasReceita: string;
  palavrasEstorno: string;
}

const lista = (t: string) =>
  t
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p !== '');

/** Converte o estado da tela no corpo aceito pela API (só ids numéricos; ignorar zera meio e responsável). */
export function paraMapeamento(
  proprietarios: PreviaPlanilhaDto['proprietarios'],
  e: EstadoMapeamento,
): MapeamentoPlanilha {
  return {
    proprietarios: proprietarios.map(({ valor }) => {
      const c = e.escolhas[valor];
      if (!c || c.ignorar)
        return { valor, meioPagamentoId: null, responsavelId: null, ignorar: !!c?.ignorar };
      return {
        valor,
        meioPagamentoId: c.meio ? Number(c.meio) : null,
        responsavelId: c.quem ? Number(c.quem) : null,
        ignorar: false,
      };
    }),
    palavrasReceita: lista(e.palavrasReceita),
    palavrasEstorno: lista(e.palavrasEstorno),
  };
}

interface Props {
  proprietarios: PreviaPlanilhaDto['proprietarios'];
  estado: EstadoMapeamento;
  aoMudar(e: EstadoMapeamento): void;
  aoEnviar(): void;
  enviando: boolean;
}

export function MapeamentoProprietarios({ proprietarios, estado, aoMudar, aoEnviar, enviando }: Props) {
  const meios = useMeios(false);
  const responsaveis = useResponsaveis(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => titulo.current?.focus(), []);
  const pendente = meios.isPending || responsaveis.isPending;
  const falhou = !pendente && (meios.isError || responsaveis.isError);
  const semMeio = !pendente && !falhou && (meios.data?.itens.length ?? 0) === 0;
  const semResp = !pendente && !falhou && (responsaveis.data?.itens.length ?? 0) === 0;
  const pronto = !pendente && !falhou && !semMeio && !semResp;
  const atual = (v: string): EscolhaProprietario =>
    estado.escolhas[v] ?? { meio: '', quem: '', ignorar: false };
  const mudar = (v: string, parcial: Partial<EscolhaProprietario>) =>
    aoMudar({ ...estado, escolhas: { ...estado.escolhas, [v]: { ...atual(v), ...parcial } } });

  return (
    <section aria-labelledby="titulo-mapeamento" className="flex flex-col gap-4">
      <h2 id="titulo-mapeamento" ref={titulo} tabIndex={-1} className="text-lg font-semibold">
        {T.proprietarios}
      </h2>
      {pendente && (
        <p role="status" aria-busy="true">
          {textos.estado.carregando}
        </p>
      )}
      {falhou && (
        <div className="flex flex-col items-start gap-3">
          <Aviso tom="erro">{textos.estado.erro}</Aviso>
          <button
            type="button"
            className={BOTAO_PRIMARIO}
            onClick={() => {
              if (meios.isError) void meios.refetch();
              if (responsaveis.isError) void responsaveis.refetch();
            }}
          >
            {textos.estado.tentarDeNovo}
          </button>
        </div>
      )}
      {semMeio && <Aviso tom="info">{T.semMeio}</Aviso>}
      {semResp && <Aviso tom="info">{T.semResponsavel}</Aviso>}
      {pronto && (
        <ul className="flex flex-col gap-4">
          {proprietarios.map(({ valor, linhas }, i) => {
            const c = atual(valor);
            const falta = !c.ignorar && (!c.meio || !c.quem);
            const idAviso = `imp-aviso-${i}`;
            const descrito = falta ? idAviso : undefined;
            return (
              <li key={valor} className="flex flex-col gap-2 rounded-md border border-slate-300 p-3">
                <p className="font-medium">{T.proprietario(valor, linhas)}</p>
                <label htmlFor={`imp-meio-${i}`} className="text-sm font-medium">
                  {T.meioDe(valor)}
                </label>
                <select
                  id={`imp-meio-${i}`}
                  className={CLASSE_SELECT}
                  value={c.meio}
                  disabled={c.ignorar}
                  aria-describedby={descrito}
                  onChange={(ev) => mudar(valor, { meio: ev.target.value })}
                >
                  <option value="">{T.escolha}</option>
                  {(meios.data?.itens ?? []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome}
                    </option>
                  ))}
                </select>
                <label htmlFor={`imp-quem-${i}`} className="text-sm font-medium">
                  {T.quemDe(valor)}
                </label>
                <select
                  id={`imp-quem-${i}`}
                  className={CLASSE_SELECT}
                  value={c.quem}
                  disabled={c.ignorar}
                  aria-describedby={descrito}
                  onChange={(ev) => mudar(valor, { quem: ev.target.value })}
                >
                  <option value="">{T.escolha}</option>
                  {(responsaveis.data?.itens ?? []).map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nome}
                    </option>
                  ))}
                </select>
                {falta && (
                  <p id={idAviso} className="text-sm text-amber-800 dark:text-amber-300">
                    {T.faltaMapear}
                  </p>
                )}
                <label className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5"
                    checked={c.ignorar}
                    onChange={(ev) => mudar(valor, { ignorar: ev.target.checked })}
                  />
                  {T.ignorar(valor)}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <CampoTexto
        rotulo={T.palavrasReceita}
        value={estado.palavrasReceita}
        onChange={(ev) => aoMudar({ ...estado, palavrasReceita: ev.target.value })}
      />
      <CampoTexto
        rotulo={T.palavrasEstorno}
        value={estado.palavrasEstorno}
        onChange={(ev) => aoMudar({ ...estado, palavrasEstorno: ev.target.value })}
      />
      <p className="text-sm">{T.palavrasAjuda}</p>
      <button type="button" className={BOTAO_PRIMARIO} disabled={enviando || !pronto} onClick={aoEnviar}>
        {T.verPrevia}
      </button>
    </section>
  );
}
