import type { SessaoAtivaDto } from '@extrato/shared';
import { useEffect, useRef, useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { mensagemDoErro } from '../../lib/erros';
import { formatarDataHora } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useEncerrarOutrasSessoes, useEncerrarSessao, useSessoes } from './api';

const BOTAO_SECUNDARIO =
  'min-h-11 rounded-md border border-slate-400 px-4 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';
const MAX_UA = 60;

/** `userAgent` resumido para caber na linha; o texto completo vai no `title`. */
function resumir(ua: string | null): string {
  if (!ua) return textos.sessoes.aparelhoDesconhecido;
  return ua.length > MAX_UA ? `${ua.slice(0, MAX_UA - 1)}…` : ua;
}

/** S-20 / RF-AUT-08: sessões ativas, com encerramento individual e das outras. */
export function SecaoSessoes() {
  const consulta = useSessoes();
  const encerrar = useEncerrarSessao();
  const outras = useEncerrarOutrasSessoes();
  const { anunciar } = useAvisos();
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const botoesEncerrar = useRef(new Map<string, HTMLButtonElement>());
  const botaoConfirmar = useRef<HTMLButtonElement>(null);

  // Ao abrir a confirmação, o foco vai ao botão de confirmar.
  useEffect(() => {
    if (confirmando !== null) botaoConfirmar.current?.focus();
  }, [confirmando]);

  /** Depois do próximo commit: foca o "Encerrar" do item, ou o título se o item sumiu. */
  function devolverFoco(id: string) {
    setTimeout(() => (botoesEncerrar.current.get(id) ?? titulo.current)?.focus(), 0);
  }

  const itens = consulta.data?.itens ?? [];
  const haOutras = itens.some((s) => !s.atual);

  // O item (e o botão) some da lista: o foco vai ao título da seção, que é estável.
  function aposRemover() {
    setTimeout(() => titulo.current?.focus(), 0);
  }

  function encerrarUma(s: SessaoAtivaDto) {
    setErro(null);
    encerrar.mutate(s.id, {
      onSuccess: () => {
        setConfirmando(null);
        anunciar(textos.sessoes.encerrada);
        aposRemover();
      },
      onError: (e) => {
        setConfirmando(null);
        setErro(mensagemDoErro(e));
        devolverFoco(s.id);
      },
    });
  }

  function encerrarOutras() {
    setErro(null);
    outras.mutate(undefined, {
      onSuccess: () => {
        anunciar(textos.sessoes.outrasEncerradas);
        aposRemover();
      },
      onError: (e) => setErro(mensagemDoErro(e)),
    });
  }

  return (
    <section aria-labelledby="titulo-sessoes" className="flex flex-col gap-3">
      <h2 id="titulo-sessoes" ref={titulo} tabIndex={-1} className="text-lg font-semibold outline-none">
        {textos.sessoes.titulo}
      </h2>
      <p className="text-sm text-slate-600 dark:text-slate-300">{textos.sessoes.descricao}</p>
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: textos.sessoes.vazio }}>
        <ul className="flex flex-col gap-2">
          {itens.map((s) => (
            <li key={s.id} className="flex flex-col gap-2 rounded-md border border-slate-300 p-3">
              <p className="font-medium" title={s.userAgent ?? undefined}>
                {resumir(s.userAgent)}
                {s.atual && <span className="ml-2 text-sm font-normal">({textos.sessoes.atual})</span>}
              </p>
              <p className="text-sm">
                {textos.sessoes.criadaEm} {formatarDataHora(s.criadaEm)}
                {' · '}
                {textos.sessoes.ultimoUso} {formatarDataHora(s.ultimoUsoEm)}
              </p>
              {!s.atual &&
                (confirmando === s.id ? (
                  <fieldset className="m-0 flex min-w-0 gap-2 border-0 p-0">
                    <legend className="sr-only">{textos.sessoes.confirmarEncerrar}</legend>
                    <button
                      ref={botaoConfirmar}
                      type="button"
                      className={BOTAO_PRIMARIO}
                      disabled={encerrar.isPending}
                      onClick={() => encerrarUma(s)}
                    >
                      {textos.sessoes.confirmar}
                    </button>
                    <button
                      type="button"
                      className={BOTAO_SECUNDARIO}
                      disabled={encerrar.isPending}
                      onClick={() => {
                        setConfirmando(null);
                        devolverFoco(s.id);
                      }}
                    >
                      {textos.sessoes.cancelar}
                    </button>
                  </fieldset>
                ) : (
                  <div>
                    <button
                      ref={(el) => {
                        if (el) botoesEncerrar.current.set(s.id, el);
                        else botoesEncerrar.current.delete(s.id);
                      }}
                      type="button"
                      className={BOTAO_SECUNDARIO}
                      onClick={() => setConfirmando(s.id)}
                    >
                      {textos.sessoes.encerrar}
                    </button>
                  </div>
                ))}
            </li>
          ))}
        </ul>
        {haOutras && (
          <div>
            <button
              type="button"
              className={BOTAO_SECUNDARIO}
              disabled={outras.isPending}
              onClick={encerrarOutras}
            >
              {textos.sessoes.encerrarOutras}
            </button>
          </div>
        )}
      </EstadoConsulta>
    </section>
  );
}
