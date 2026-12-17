import { type ConferenciaDto, formatarBRL, STATUS_PENDENTES } from '@extrato/shared';
import { useEffect, useId, useRef, useState } from 'react';
import { Aviso } from '../../components/Aviso';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from '../../components/classes';
import { Valor } from '../../components/Valor';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { formatarDataHora } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useFecharFatura, useReabrirFatura } from './api';
import { ROTULO_STATUS_ITEM } from './rotulos';

const T = textos.conferencia;

type Pendencia = { status: string; quantidade: number };
type Foco = 'fechar' | 'reabrir' | 'confirmar' | null;

/** HU-22: fechar (resumo final + nota) e reabrir a fatura, na S-12. */
export function FecharFatura({ conferencia }: { conferencia: ConferenciaDto }) {
  const { fatura, contagem } = conferencia;
  const fechar = useFecharFatura(fatura.id);
  const reabrir = useReabrirFatura(fatura.id);
  const [resumo, setResumo] = useState(false);
  // "Ainda falta resolver": a lista sai das contagens ATUAIS (resolver um item a atualiza). A lista
  // de um 409 FATURA_COM_PENDENCIAS vale só até a conferência mudar.
  const [mostrarFaltas, setMostrarFaltas] = useState(false);
  const [faltasDaApi, setFaltasDaApi] = useState<{
    de: ConferenciaDto['contagem'];
    lista: Pendencia[];
  } | null>(null);
  const [nota, setNota] = useState('');
  const [erroNota, setErroNota] = useState<string | null>(null);
  const [confirmandoReabrir, setConfirmandoReabrir] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [foco, setFoco] = useState<Foco>(null);
  const idNota = useId();
  const refNota = useRef<HTMLTextAreaElement>(null);
  const refFechar = useRef<HTMLButtonElement>(null);
  const refReabrir = useRef<HTMLButtonElement>(null);
  const refConfirmarReabrir = useRef<HTMLButtonElement>(null);

  const pendentes: Pendencia[] = STATUS_PENDENTES.filter((s) => contagem[s] > 0).map((status) => ({
    status,
    quantidade: contagem[status],
  }));
  const fechada = fatura.status === 'FECHADA';
  const faltas = mostrarFaltas
    ? faltasDaApi && faltasDaApi.de === contagem
      ? faltasDaApi.lista
      : pendentes
    : null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: `fechada` reexecuta quando o botão de destino passa a existir.
  useEffect(() => {
    if (foco === null) return;
    const alvo = { fechar: refFechar, reabrir: refReabrir, confirmar: refConfirmarReabrir }[foco];
    // Se o botão ainda não existe (a conferência nova não chegou), tenta de novo no próximo render.
    if (!alvo.current) return;
    alvo.current.focus();
    setFoco(null);
  }, [foco, fechada]);

  function tocarFechar() {
    setErro(null);
    setFaltasDaApi(null);
    if (pendentes.length > 0) {
      setMostrarFaltas(true);
      return;
    }
    setMostrarFaltas(false);
    setResumo(true);
  }

  async function confirmarFechamento() {
    setErro(null);
    const texto = nota.trim();
    if (fatura.diferenca !== 0 && texto === '') {
      setErroNota(T.notaObrigatoria);
      refNota.current?.focus();
      return;
    }
    setErroNota(null);
    try {
      await fechar.mutateAsync({ nota: texto === '' ? null : texto });
      setResumo(false);
      setNota('');
      setFoco('reabrir');
    } catch (e) {
      if (e instanceof ErroApi && e.code === 'FATURA_COM_PENDENCIAS') {
        setFaltasDaApi({ de: contagem, lista: e.dados?.pendencias ?? [] });
        setMostrarFaltas(true);
        setResumo(false);
        return;
      }
      if (e instanceof ErroApi && e.code === 'NOTA_FECHAMENTO_OBRIGATORIA') {
        setErroNota(e.erros[0]?.mensagem ?? e.detail);
        refNota.current?.focus();
        return;
      }
      setErro(mensagemDoErro(e));
    }
  }

  async function confirmarReabertura() {
    setErro(null);
    try {
      await reabrir.mutateAsync(undefined);
      setConfirmandoReabrir(false);
      setFoco('fechar');
    } catch (e) {
      setErro(mensagemDoErro(e));
    }
  }

  if (fechada) {
    return (
      <section className="flex flex-col gap-2">
        {fatura.fechadaEm && (
          <p className="text-sm font-medium">
            {T.fechadaEm(formatarDataHora(fatura.fechadaEm).slice(0, 10))}
          </p>
        )}
        {fatura.notaFechamento && (
          <p className="text-sm">{`${T.notaFechamento}: ${fatura.notaFechamento}`}</p>
        )}
        {erro && <Aviso tom="erro">{erro}</Aviso>}
        {confirmandoReabrir ? (
          <div className="flex flex-wrap gap-2">
            <button
              ref={refConfirmarReabrir}
              type="button"
              className={BOTAO_PRIMARIO}
              disabled={reabrir.isPending}
              onClick={() => void confirmarReabertura()}
            >
              {textos.lista.confirmar}
            </button>
            <button
              type="button"
              className={BOTAO_SECUNDARIO}
              onClick={() => {
                setConfirmandoReabrir(false);
                setFoco('reabrir');
              }}
            >
              {textos.lista.cancelar}
            </button>
          </div>
        ) : (
          <button
            ref={refReabrir}
            type="button"
            className={`${BOTAO_SECUNDARIO} self-start`}
            onClick={() => {
              setConfirmandoReabrir(true);
              setFoco('confirmar');
            }}
          >
            {T.reabrir}
          </button>
        )}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-3">
      {erro && <Aviso tom="erro">{erro}</Aviso>}
      {faltas && faltas.length > 0 && (
        <Aviso tom="info">
          <p>{T.faltam}</p>
          <ul>
            {faltas.map((p) => (
              <li key={p.status}>
                {T.faltaItem(
                  ROTULO_STATUS_ITEM[p.status as keyof typeof ROTULO_STATUS_ITEM] ?? p.status,
                  p.quantidade,
                )}
              </li>
            ))}
          </ul>
        </Aviso>
      )}
      {resumo ? (
        <div className="flex flex-col gap-3 rounded-xl border border-linha p-3">
          <h2 className="font-semibold">{T.resumoFinal}</h2>
          <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
            <dt>{T.totalFatura}</dt>
            <dd className="text-right font-medium">
              <Valor centavos={fatura.totalFatura} />
            </dd>
            <dt>{T.totalLancado}</dt>
            <dd className="text-right font-medium">
              <Valor centavos={fatura.totalLancado} />
            </dd>
            <dt>{T.diferenca}</dt>
            <dd className="text-right font-medium">
              <Valor centavos={fatura.diferenca} />
            </dd>
          </dl>
          <div className="flex flex-col gap-1">
            <label htmlFor={idNota} className="text-sm font-medium">
              {T.notaFechamento}
            </label>
            <textarea
              id={idNota}
              ref={refNota}
              value={nota}
              maxLength={300}
              rows={3}
              aria-invalid={erroNota ? true : undefined}
              aria-describedby={erroNota ? `${idNota}-erro` : undefined}
              onChange={(e) => {
                setNota(e.target.value);
                setErroNota(null);
              }}
              className={`rounded-xl border bg-superficie px-3 py-2 text-base text-texto focus-visible:outline-2 focus-visible:outline-offset-2 ${
                erroNota ? 'border-perigo' : 'border-campo'
              }`}
            />
            {erroNota && (
              <p id={`${idNota}-erro`} className="text-sm text-perigo">
                {erroNota}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={BOTAO_PRIMARIO}
              aria-busy={fechar.isPending || undefined}
              disabled={fechar.isPending}
              onClick={() => void confirmarFechamento()}
            >
              {T.confirmarFechar}
            </button>
            <button
              type="button"
              className={BOTAO_SECUNDARIO}
              onClick={() => {
                setResumo(false);
                setErroNota(null);
                setFoco('fechar');
              }}
            >
              {textos.lista.cancelar}
            </button>
          </div>
        </div>
      ) : (
        <button
          ref={refFechar}
          type="button"
          aria-disabled={pendentes.length > 0 ? true : undefined}
          className={`${BOTAO_PRIMARIO} self-start ${pendentes.length > 0 ? 'opacity-60' : ''}`}
          onClick={tocarFechar}
        >
          {T.fechar}
        </button>
      )}
    </section>
  );
}
