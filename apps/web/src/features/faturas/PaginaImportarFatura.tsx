import { TAMANHO_MAXIMO_PDF } from '@extrato/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT, LINK } from '../../components/classes';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useMeios } from '../cadastros/api';
import { usePadroes } from '../lancamentos/api';
import { useImportarFatura } from './api';

const T = textos.faturas;
const CODIGOS_SENHA = ['PDF_COM_SENHA', 'SENHA_PDF_INCORRETA'];

function validarArquivo(f: File): string | null {
  if (!f.name.toLowerCase().endsWith('.pdf')) return T.extensaoInvalida;
  if (f.size > TAMANHO_MAXIMO_PDF) return T.grande;
  return null;
}

export function PaginaImportarFatura() {
  const navegar = useNavigate();
  const meios = useMeios(false);
  const padroes = usePadroes();
  const importar = useImportarFatura();
  const [cartao, setCartao] = useState('');
  const [mesEscolhido, setMesEscolhido] = useState<string | null>(null);
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erroArquivo, setErroArquivo] = useState<string | null>(null);
  const [erroCampos, setErroCampos] = useState<string | null>(null);
  const [senha, setSenha] = useState('');
  const [pedeSenha, setPedeSenha] = useState(false);
  const [erroSenha, setErroSenha] = useState<string | null>(null);
  const [pedeSubstituir, setPedeSubstituir] = useState(false);
  const [jaImportada, setJaImportada] = useState<{ detail: string; faturaId: number | null } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const enviando = useRef(false);
  const senhaRef = useRef<HTMLInputElement>(null);

  const mes = mesEscolhido ?? padroes.data?.hoje.slice(0, 7) ?? '';
  const creditos = (meios.data?.itens ?? []).filter((m) => m.tipo === 'CREDITO' && m.ativo);
  const semCredito = meios.isSuccess && creditos.length === 0;

  const [pedidosDeSenha, setPedidosDeSenha] = useState(0);
  // Cada pedido de senha (inclusive repetido) devolve o foco ao campo.
  useEffect(() => {
    if (pedidosDeSenha > 0) senhaRef.current?.focus();
  }, [pedidosDeSenha]);

  function limparAvisos() {
    setErro(null);
    setErroSenha(null);
    setPedeSubstituir(false);
    setJaImportada(null);
  }

  async function enviar(substituir: boolean) {
    if (enviando.current) return;
    setErroCampos(null);
    if (!cartao) return setErroCampos(T.selecioneCartao);
    if (!mes) return setErroCampos(T.informeMes);
    if (!arquivo) return setErroArquivo((e) => e ?? T.selecioneArquivo);
    limparAvisos();
    enviando.current = true;
    try {
      const conf = await importar.mutateAsync({
        arquivo,
        meioPagamentoId: Number(cartao),
        competencia: mes,
        substituir,
        ...(senha ? { senha } : {}),
      });
      setSenha('');
      navegar(`/faturas/${conf.fatura.id}`);
    } catch (e) {
      tratar(e);
    } finally {
      enviando.current = false;
    }
  }

  function tratar(e: unknown) {
    if (!(e instanceof ErroApi)) return setErro(mensagemDoErro(e));
    if (CODIGOS_SENHA.includes(e.code)) {
      setSenha('');
      setPedeSenha(true);
      setErroSenha(e.detail);
      setPedidosDeSenha((n) => n + 1);
    } else if (e.code === 'FATURA_EXISTENTE') {
      setPedeSubstituir(true);
    } else if (e.code === 'FATURA_JA_IMPORTADA') {
      setJaImportada({ detail: e.detail, faturaId: e.dados?.faturaId ?? null });
    } else if (e.code === 'FATURA_NAO_RECONHECIDA') {
      setErro(T.naoLida);
    } else {
      setErro(mensagemDoErro(e));
    }
  }

  function escolherArquivo(f: File | undefined) {
    limparAvisos();
    const msg = f ? validarArquivo(f) : null;
    setErroArquivo(msg);
    setArquivo(f && !msg ? f : null);
  }

  function aoEnviar(ev: FormEvent) {
    ev.preventDefault();
    void enviar(false);
  }

  const ocupado = importar.isPending;
  const idErroSenha = 'fat-senha-erro';
  const idErroArquivo = 'fat-arquivo-erro';

  return (
    <section className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold">{T.importar}</h1>
      {semCredito ? (
        <div className="flex flex-col items-start gap-2">
          <Aviso tom="info">{T.semCredito}</Aviso>
          <Link to="/mais/cadastros" className={LINK}>
            {T.irParaCadastros}
          </Link>
        </div>
      ) : (
        <form noValidate onSubmit={aoEnviar} className="flex max-w-sm flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label htmlFor="fat-cartao" className="text-sm font-medium">
              {T.cartao}
            </label>
            <select
              id="fat-cartao"
              value={cartao}
              onChange={(ev) => {
                setCartao(ev.target.value);
                limparAvisos();
              }}
              className={CLASSE_SELECT}
            >
              <option value="">{textos.importacao.escolha}</option>
              {creditos.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="fat-mes" className="text-sm font-medium">
              {T.mes}
            </label>
            <input
              id="fat-mes"
              type="month"
              value={mes}
              onChange={(ev) => {
                setMesEscolhido(ev.target.value);
                limparAvisos();
              }}
              className={CLASSE_SELECT}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="fat-arquivo" className="text-sm font-medium">
              {T.arquivo}
            </label>
            <input
              id="fat-arquivo"
              type="file"
              accept="application/pdf"
              aria-invalid={erroArquivo ? true : undefined}
              aria-describedby={erroArquivo ? idErroArquivo : undefined}
              onChange={(ev) => escolherArquivo(ev.target.files?.[0])}
              className="min-h-11 text-base"
            />
            {erroArquivo && (
              <p id={idErroArquivo} className="text-sm text-red-700 dark:text-red-400">
                {erroArquivo}
              </p>
            )}
          </div>
          {pedeSenha && (
            <div className="flex flex-col gap-2">
              <label htmlFor="fat-senha" className="text-sm font-medium">
                {T.senha}
              </label>
              <input
                id="fat-senha"
                ref={senhaRef}
                type="password"
                autoComplete="off"
                value={senha}
                onChange={(ev) => setSenha(ev.target.value)}
                aria-invalid={erroSenha ? true : undefined}
                aria-describedby={erroSenha ? idErroSenha : undefined}
                className={CLASSE_SELECT}
              />
              {erroSenha && (
                <p id={idErroSenha} role="alert" className="text-sm text-red-700 dark:text-red-400">
                  {erroSenha}
                </p>
              )}
            </div>
          )}
          {erroCampos && <Aviso tom="erro">{erroCampos}</Aviso>}
          {erro && <Aviso tom="erro">{erro}</Aviso>}
          {jaImportada && (
            <div className="flex flex-col items-start gap-2">
              <Aviso tom="erro">{jaImportada.detail}</Aviso>
              {jaImportada.faturaId !== null && (
                <Link to={`/faturas/${jaImportada.faturaId}`} className={LINK}>
                  {T.abrirConferencia}
                </Link>
              )}
            </div>
          )}
          {pedeSubstituir && (
            <div className="flex flex-col items-start gap-2">
              <Aviso tom="info">{T.substituirPergunta}</Aviso>
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                aria-disabled={ocupado}
                onClick={() => !ocupado && void enviar(true)}
              >
                {T.substituir}
              </button>
            </div>
          )}
          <button type="submit" className={BOTAO_PRIMARIO} aria-disabled={ocupado}>
            {ocupado ? T.enviando : T.enviar}
          </button>
        </form>
      )}
    </section>
  );
}
