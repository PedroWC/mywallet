import { descricaoComParcela, formatarBRL, type MovimentoAReceberDto } from '@extrato/shared';
import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { useAvisos } from '../../components/Avisos';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { usePadroes } from '../lancamentos/api';
import { useExcluirAcerto, useExtratoResponsavel } from './api';
import { FormAcerto } from './FormAcerto';
import { situacaoTexto } from './PaginaAReceber';
import { montarResumoAReceber } from './resumo-texto';

const T = textos.aReceber;
const ddmm = (data: string) => `${data.slice(8, 10)}/${data.slice(5, 7)}`;

function LinhaAcerto({
  m,
  aoExcluido,
}: {
  m: Extract<MovimentoAReceberDto, { origem: 'ACERTO' }>;
  aoExcluido(): void;
}) {
  const excluir = useExcluirAcerto();
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const botao = useRef<HTMLButtonElement>(null);
  const focarBotao = useRef(false);

  useEffect(() => {
    if (!confirmando && focarBotao.current) {
      focarBotao.current = false;
      botao.current?.focus();
    }
  }, [confirmando]);

  async function confirmar() {
    setErro(null);
    try {
      await excluir.mutateAsync(m.id);
      aoExcluido();
    } catch (e) {
      setErro(mensagemDoErro(e));
    }
  }
  function cancelar() {
    focarBotao.current = true;
    setConfirmando(false);
  }

  return (
    <li className="flex flex-col gap-1 py-2">
      <div className="flex justify-between gap-3">
        <span>
          {ddmm(m.data)} <span aria-hidden="true">✓</span>{' '}
          {m.sentido === 'RECEBIDO' ? T.acertoRecebido : T.acertoPago}
          {m.descricao ? ` · ${m.descricao}` : ''}
        </span>
        <span className="tabular-nums">{formatarBRL(m.valor)}</span>
      </div>
      {confirmando ? (
        <div className="flex flex-col gap-2">
          <p>{T.confirmarExclusao}</p>
          {erro && <Aviso tom="erro">{erro}</Aviso>}
          <div className="flex gap-2">
            <button
              type="button"
              className={BOTAO_PRIMARIO}
              disabled={excluir.isPending}
              onClick={() => void confirmar()}
            >
              {textos.lista.confirmar}
            </button>
            <button type="button" className={BOTAO_SECUNDARIO} onClick={cancelar}>
              {textos.lista.cancelar}
            </button>
          </div>
        </div>
      ) : (
        <button
          ref={botao}
          type="button"
          className={`${LINK} self-start`}
          onClick={() => setConfirmando(true)}
        >
          {T.excluirAcerto}
        </button>
      )}
    </li>
  );
}

/** S-16: extrato do responsável, registro e exclusão de acerto, resumo copiável (HU-23). */
export function PaginaResponsavelAReceber() {
  const { responsavelId } = useParams();
  const id = Number(responsavelId);
  const consulta = useExtratoResponsavel(id);
  const padroes = usePadroes();
  const { anunciar } = useAvisos();
  const [registrando, setRegistrando] = useState(false);
  const [falhaCopia, setFalhaCopia] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const botaoRegistrar = useRef<HTMLButtonElement>(null);
  const focarRegistrar = useRef(false);

  useEffect(() => {
    if (!registrando && focarRegistrar.current) {
      focarRegistrar.current = false;
      botaoRegistrar.current?.focus();
    }
  }, [registrando]);

  if (
    !Number.isInteger(id) ||
    id <= 0 ||
    (consulta.error instanceof ErroApi && consulta.error.status === 404)
  ) {
    return (
      <section className="flex flex-col gap-3">
        <Link to="/mais/a-receber" className={LINK}>
          ‹ {T.titulo}
        </Link>
        <Aviso tom="erro">{T.naoEncontrado}</Aviso>
      </section>
    );
  }

  const e = consulta.data;

  async function copiar() {
    if (!e) return;
    setFalhaCopia(false);
    try {
      if (!navigator.clipboard?.writeText) throw new Error('sem área de transferência');
      await navigator.clipboard.writeText(montarResumoAReceber(e));
      anunciar(T.copiado);
    } catch {
      setFalhaCopia(true);
    }
  }

  // RF-ARE-04: só onde o navegador compartilha; fechar a folha (AbortError) não é erro.
  const podeEnviar = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  async function enviar() {
    if (!e) return;
    setFalhaCopia(false);
    const dados = { text: montarResumoAReceber(e) };
    try {
      if (typeof navigator.canShare === 'function' && !navigator.canShare(dados)) {
        await copiar();
        return;
      }
      await navigator.share(dados);
    } catch (erro) {
      if (erro instanceof DOMException && erro.name === 'AbortError') return;
      await copiar();
    }
  }

  function depoisDoAcerto() {
    focarRegistrar.current = true;
    setRegistrando(false);
  }

  return (
    <section className="flex flex-col gap-4">
      <Link to="/mais/a-receber" className={LINK}>
        ‹ {e?.responsavel.nome ?? T.titulo}
      </Link>
      <EstadoConsulta consulta={consulta} vazio={{ mensagem: T.naoEncontrado }}>
        {e && (
          <>
            <div className="flex flex-col gap-1">
              <h1 ref={titulo} tabIndex={-1} className="text-xl font-semibold">
                {situacaoTexto(e)}
                {!e.responsavel.ativo && ` ${T.inativo}`}
              </h1>
              {e.situacao !== 'QUITADO' && (
                <p className="text-lg tabular-nums">{formatarBRL(Math.abs(e.saldo))}</p>
              )}
            </div>
            {registrando ? (
              <FormAcerto
                responsavelId={id}
                hoje={padroes.data?.hoje ?? ''}
                aoConcluir={depoisDoAcerto}
                aoCancelar={depoisDoAcerto}
              />
            ) : (
              <div className="flex flex-wrap gap-2">
                <button
                  ref={botaoRegistrar}
                  type="button"
                  className={BOTAO_PRIMARIO}
                  disabled={padroes.isPending}
                  onClick={() => setRegistrando(true)}
                >
                  {T.registrar}
                </button>
                <button type="button" className={BOTAO_SECUNDARIO} onClick={() => void copiar()}>
                  {T.copiar}
                </button>
                {podeEnviar && (
                  <button type="button" className={BOTAO_SECUNDARIO} onClick={() => void enviar()}>
                    {T.enviar}
                  </button>
                )}
              </div>
            )}
            {falhaCopia && <Aviso tom="erro">{textos.aReceber.copiarFalhou}</Aviso>}
            {e.movimentos.length === 0 ? (
              <p>{T.semMovimentos}</p>
            ) : (
              <ul className="divide-y divide-slate-300 dark:divide-slate-700">
                {e.movimentos.map((m) =>
                  m.origem === 'ACERTO' ? (
                    <LinhaAcerto key={`a${m.id}`} m={m} aoExcluido={() => titulo.current?.focus()} />
                  ) : (
                    <li key={`l${m.id}`} className="flex justify-between gap-3 py-2">
                      <span>
                        {ddmm(m.data)} {descricaoComParcela(m.descricao, m.parcela)}
                      </span>
                      <span className="tabular-nums">
                        {m.tipo === 'ESTORNO' ? '−' : ''}
                        {formatarBRL(m.valor)}
                      </span>
                    </li>
                  ),
                )}
              </ul>
            )}
            {e.truncado && <p className="text-sm">{T.truncado}</p>}
          </>
        )}
      </EstadoConsulta>
    </section>
  );
}
