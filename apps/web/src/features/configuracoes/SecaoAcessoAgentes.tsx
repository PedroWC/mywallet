import { criarTokenApiSchema, ESCOPOS_TOKEN_API, type TokenApiDto } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PERIGO, BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { formatarDataHora } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useCriarTokenApi, useRevogarTokenApi, useTokensApi } from './api';

type Entrada = { nome: string; validadeDias: number; escopos: (typeof ESCOPOS_TOKEN_API)[number][] };
const VALIDADES = [30, 90, 365] as const;
const PADRAO: Entrada = { nome: '', validadeDias: 30, escopos: [...ESCOPOS_TOKEN_API] };

/** O claro só existe aqui, em memória: nunca vai ao armazenamento (ADR-09) nem ao cache de consultas. */
type Recem = { token: string };

function dataDoStatus(t: TokenApiDto): string {
  if (t.status === 'REVOGADO' && t.revogadoEm)
    return `${textos.tokensApi.revogadoEm} ${formatarDataHora(t.revogadoEm)}`;
  const rotulo = t.status === 'EXPIRADO' ? textos.tokensApi.expirouEm : textos.tokensApi.expiraEm;
  return `${rotulo} ${formatarDataHora(t.expiraEm)}`;
}

/**
 * CA-18 / docs/melhorias.md (funcionalidade 6): tokens de API para um agente externo lançar gastos.
 * O token aparece uma única vez, na criação; a lista mostra só o prefixo.
 */
export function SecaoAcessoAgentes() {
  const consulta = useTokensApi();
  const criar = useCriarTokenApi();
  const revogar = useRevogarTokenApi();
  const { anunciar } = useAvisos();
  const [recem, setRecem] = useState<Recem | null>(null);
  const [copiaFalhou, setCopiaFalhou] = useState(false);
  const [confirmando, setConfirmando] = useState<number | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const campoToken = useRef<HTMLInputElement>(null);
  const botaoConfirmar = useRef<HTMLButtonElement>(null);
  const botoesRevogar = useRef(new Map<number, HTMLButtonElement>());
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors },
  } = useForm<Entrada>({ resolver: zodResolver(criarTokenApiSchema), defaultValues: PADRAO });

  useEffect(() => {
    if (recem) campoToken.current?.focus();
  }, [recem]);
  useEffect(() => {
    if (confirmando !== null) botaoConfirmar.current?.focus();
  }, [confirmando]);

  function aoCriar(dados: Entrada) {
    setErro(null);
    setCopiaFalhou(false);
    criar.mutate(
      { nome: dados.nome, validadeDias: dados.validadeDias, escopos: [...dados.escopos] },
      {
        onSuccess: (r) => {
          setRecem({ token: r.token });
          reset(PADRAO);
        },
        onError: (e) => {
          if (!aplicarErrosDosCampos(e, setError, ['nome', 'validadeDias', 'escopos']))
            setErro(mensagemDoErro(e));
        },
      },
    );
  }

  async function copiar() {
    if (!recem) return;
    try {
      await navigator.clipboard.writeText(recem.token);
      setCopiaFalhou(false);
      anunciar(textos.tokensApi.copiado);
    } catch {
      setCopiaFalhou(true);
      campoToken.current?.select();
    }
  }

  function concluir() {
    setRecem(null);
    setCopiaFalhou(false);
    setTimeout(() => titulo.current?.focus(), 0);
  }

  function revogarUm(t: TokenApiDto) {
    setErro(null);
    revogar.mutate(t.id, {
      onSuccess: () => {
        setConfirmando(null);
        anunciar(textos.tokensApi.revogado);
        setTimeout(() => titulo.current?.focus(), 0);
      },
      onError: (e) => {
        setConfirmando(null);
        setErro(mensagemDoErro(e));
        setTimeout(() => (botoesRevogar.current.get(t.id) ?? titulo.current)?.focus(), 0);
      },
    });
  }

  const itens = consulta.data?.itens ?? [];
  const erroEscopos = errors.escopos?.message;

  return (
    <section aria-labelledby="titulo-tokens-api" className="flex flex-col gap-3">
      <h2 id="titulo-tokens-api" ref={titulo} tabIndex={-1} className="text-xl font-bold outline-none">
        {textos.tokensApi.titulo}
      </h2>
      <p className="text-sm text-texto-2">{textos.tokensApi.descricao}</p>
      {erro && <Aviso tom="erro">{erro}</Aviso>}

      {recem ? (
        <div className="flex flex-col gap-2 rounded-2xl border border-linha p-3">
          <label htmlFor="token-recem" className="text-sm font-medium">
            {textos.tokensApi.seuToken}
          </label>
          <input
            id="token-recem"
            ref={campoToken}
            readOnly
            value={recem.token}
            onFocus={(e) => e.currentTarget.select()}
            className="min-h-11 rounded-lg border border-campo bg-superficie px-3 font-mono text-sm text-texto"
          />
          <Aviso tom="info">{textos.tokensApi.guardeAgora}</Aviso>
          {copiaFalhou && <Aviso tom="erro">{textos.tokensApi.copiarFalhou}</Aviso>}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BOTAO_SECUNDARIO} onClick={() => void copiar()}>
              {textos.tokensApi.copiar}
            </button>
            <button type="button" className={BOTAO_PRIMARIO} onClick={concluir}>
              {textos.tokensApi.concluir}
            </button>
          </div>
        </div>
      ) : (
        <form noValidate onSubmit={handleSubmit(aoCriar)} className="flex flex-col gap-3">
          <CampoTexto
            rotulo={textos.tokensApi.nome}
            placeholder={textos.tokensApi.nomeAjuda}
            autoComplete="off"
            maxLength={60}
            erro={errors.nome?.message}
            {...register('nome')}
          />
          <div className="flex flex-col gap-1">
            <label htmlFor="validade-token" className="text-sm font-medium">
              {textos.tokensApi.validade}
            </label>
            <select
              id="validade-token"
              className={CLASSE_SELECT}
              {...register('validadeDias', { valueAsNumber: true })}
            >
              {VALIDADES.map((d) => (
                <option key={d} value={d}>
                  {textos.tokensApi.validadeOpcoes[d]}
                </option>
              ))}
            </select>
          </div>
          <fieldset
            className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0"
            aria-describedby={erroEscopos ? 'erro-escopos-token' : undefined}
          >
            <legend className="mb-1 text-sm font-medium">{textos.tokensApi.permissoes}</legend>
            {ESCOPOS_TOKEN_API.map((escopo) => (
              <label key={escopo} className="flex min-h-11 items-center gap-2 text-base">
                <input type="checkbox" value={escopo} className="size-5" {...register('escopos')} />
                {textos.tokensApi.escopos[escopo]}
              </label>
            ))}
            {erroEscopos && (
              <p id="erro-escopos-token" role="alert" className="text-sm text-perigo">
                {textos.tokensApi.escolhaPermissao}
              </p>
            )}
          </fieldset>
          <div>
            <button type="submit" className={BOTAO_PRIMARIO} disabled={criar.isPending}>
              {criar.isPending ? textos.tokensApi.criando : textos.tokensApi.criar}
            </button>
          </div>
        </form>
      )}

      <EstadoConsulta consulta={consulta} vazio={{ mensagem: textos.tokensApi.vazio }}>
        <ul className="flex flex-col gap-2">
          {itens.map((t) => (
            <li key={t.id} className="flex flex-col gap-1 rounded-2xl border border-linha p-3">
              <p className="font-medium">
                {t.nome}
                <span className="ml-2 rounded-full border border-linha px-2 py-0.5 text-sm font-normal">
                  {textos.tokensApi.status[t.status]}
                </span>
              </p>
              <p className="font-mono text-sm">{t.prefixo}…</p>
              <p className="text-sm">{t.escopos.map((e) => textos.tokensApi.escopos[e] ?? e).join(' · ')}</p>
              <p className="text-sm">
                {dataDoStatus(t)}
                {' · '}
                {textos.tokensApi.ultimoUso}:{' '}
                {t.ultimoUsoEm ? formatarDataHora(t.ultimoUsoEm) : textos.tokensApi.nuncaUsado}
              </p>
              {t.status === 'ATIVO' &&
                (confirmando === t.id ? (
                  <fieldset className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
                    <legend className="mb-1 text-sm">{textos.tokensApi.confirmarRevogar}</legend>
                    <div className="flex gap-2">
                      <button
                        ref={botaoConfirmar}
                        type="button"
                        className={BOTAO_PERIGO}
                        disabled={revogar.isPending}
                        onClick={() => revogarUm(t)}
                      >
                        {textos.tokensApi.confirmar}
                      </button>
                      <button
                        type="button"
                        className={BOTAO_SECUNDARIO}
                        disabled={revogar.isPending}
                        onClick={() => {
                          setConfirmando(null);
                          setTimeout(() => botoesRevogar.current.get(t.id)?.focus(), 0);
                        }}
                      >
                        {textos.tokensApi.cancelar}
                      </button>
                    </div>
                  </fieldset>
                ) : (
                  <div>
                    <button
                      ref={(el) => {
                        if (el) botoesRevogar.current.set(t.id, el);
                        else botoesRevogar.current.delete(t.id);
                      }}
                      type="button"
                      className={BOTAO_SECUNDARIO}
                      onClick={() => setConfirmando(t.id)}
                    >
                      {textos.tokensApi.revogar}
                    </button>
                  </div>
                ))}
            </li>
          ))}
        </ul>
      </EstadoConsulta>
    </section>
  );
}
