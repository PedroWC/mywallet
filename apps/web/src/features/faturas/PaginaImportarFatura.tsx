import { TAMANHO_MAXIMO_PDF } from '@extrato/shared';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { CabecalhoSubpagina } from '../../components/CabecalhoSubpagina';
import { CampoArquivo } from '../../components/CampoArquivo';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO, CLASSE_SELECT, LINK } from '../../components/classes';
import { EstadoConsulta } from '../../components/EstadoConsulta';
import { SeletorDeMes } from '../../components/SeletorDeMes';
import { SeletorDeOpcoes } from '../../components/SeletorDeOpcoes';
import { ErroApi } from '../../lib/api';
import { mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useMeios } from '../cadastros/api';
import { usePadroes } from '../lancamentos/api';
import { useImportarFatura } from './api';

const T = textos.faturas;
const CODIGOS_SENHA = ['PDF_COM_SENHA', 'SENHA_PDF_INCORRETA'];

function validarTamanho(f: File): string | null {
  return f.size > TAMANHO_MAXIMO_PDF ? T.grande : null;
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
  const [erroCartao, setErroCartao] = useState<string | null>(null);
  const [erroMes, setErroMes] = useState<string | null>(null);
  const [senha, setSenha] = useState('');
  const [pedeSenha, setPedeSenha] = useState(false);
  const [erroSenha, setErroSenha] = useState<string | null>(null);
  const [pedeSubstituir, setPedeSubstituir] = useState(false);
  const [jaImportada, setJaImportada] = useState<{ detail: string; faturaId: number | null } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const enviando = useRef(false);
  const senhaRef = useRef<HTMLInputElement>(null);
  const substituirRef = useRef<HTMLButtonElement>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);

  const mes = mesEscolhido ?? padroes.data?.hoje.slice(0, 7) ?? '';
  const creditos = (meios.data?.itens ?? []).filter((m) => m.tipo === 'CREDITO' && m.ativo);

  const [pedidosDeSenha, setPedidosDeSenha] = useState(0);
  // Cada pedido de senha (inclusive repetido) devolve o foco ao campo.
  useEffect(() => {
    if (pedidosDeSenha > 0) senhaRef.current?.focus();
  }, [pedidosDeSenha]);
  useEffect(() => {
    if (pedeSubstituir) substituirRef.current?.focus();
  }, [pedeSubstituir]);
  useEffect(() => {
    if (jaImportada) (linkRef.current ?? document.getElementById('fat-ja-importada'))?.focus();
  }, [jaImportada]);

  function limparAvisos() {
    setErro(null);
    setErroSenha(null);
    setPedeSubstituir(false);
    setJaImportada(null);
  }

  async function enviar(substituir: boolean) {
    if (enviando.current) return;
    setErroCartao(null);
    setErroMes(null);
    if (!cartao) {
      setErroCartao(T.selecioneCartao);
      return document.getElementById('fat-cartao')?.focus();
    }
    if (!mes) {
      setErroMes(T.informeMes);
      return;
    }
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
      // Arquivo e senha não ficam no estado da mutation (nem em `variables`) depois da resposta.
      importar.reset();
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

  /** O `CampoArquivo` já recusou o que não é PDF (e avisou); aqui só falta o limite de tamanho. */
  function escolherArquivo(f: File | null) {
    limparAvisos();
    const msg = f ? validarTamanho(f) : null;
    setErroArquivo(msg);
    setArquivo(f && !msg ? f : null);
  }

  function aoEnviar(ev: FormEvent) {
    ev.preventDefault();
    void enviar(false);
  }

  const ocupado = importar.isPending;
  const idErroSenha = 'fat-senha-erro';

  return (
    <section className="flex flex-col gap-4" aria-busy={ocupado}>
      <CabecalhoSubpagina titulo={T.importar} voltarPara="/faturas" rotuloVoltar={textos.faturas.titulo} />
      <EstadoConsulta
        consulta={{
          isPending: meios.isPending,
          isError: meios.isError,
          data: creditos,
          refetch: meios.refetch,
        }}
        vazio={{
          mensagem: T.semCredito,
          acao: (
            <Link to="/mais/cadastros" className={LINK}>
              {T.irParaCadastros}
            </Link>
          ),
        }}
      >
        <form noValidate onSubmit={aoEnviar} className="flex max-w-sm flex-col gap-4">
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium">{T.cartao}</span>
            <div id="fat-cartao" tabIndex={-1} className="outline-none">
              <SeletorDeOpcoes
                rotulo={T.cartao}
                opcoes={creditos.map((m) => ({ id: String(m.id), rotulo: m.nome, icone: 'cartao' }))}
                valor={cartao}
                idErro={erroCartao ? 'fat-cartao-erro' : undefined}
                onChange={(id) => {
                  setCartao(id);
                  setErroCartao(null);
                  limparAvisos();
                }}
              />
            </div>
            {erroCartao && (
              <p id="fat-cartao-erro" className="text-sm text-perigo">
                {erroCartao}
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <SeletorDeMes
              rotulo={T.mes}
              valor={mes}
              onChange={(v) => {
                setMesEscolhido(v);
                setErroMes(null);
                limparAvisos();
              }}
            />
            {erroMes && (
              <p id="fat-mes-erro" className="text-sm text-perigo">
                {erroMes}
              </p>
            )}
          </div>
          <CampoArquivo
            rotulo={T.arquivo}
            accept=".pdf,application/pdf"
            mensagemTipoInvalido={T.extensaoInvalida}
            erro={erroArquivo ?? undefined}
            onArquivo={escolherArquivo}
          />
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
                <p id={idErroSenha} role="alert" className="text-sm text-perigo">
                  {erroSenha}
                </p>
              )}
            </div>
          )}
          {erro && (
            <div className="flex flex-col items-start gap-2">
              <Aviso tom="erro">{erro}</Aviso>
              <button
                type="button"
                className={BOTAO_SECUNDARIO}
                aria-disabled={ocupado}
                onClick={() => !ocupado && void enviar(false)}
              >
                {textos.estado.tentarDeNovo}
              </button>
            </div>
          )}
          {jaImportada && (
            <div className="flex flex-col items-start gap-2">
              <Aviso tom="erro">{jaImportada.detail}</Aviso>
              {jaImportada.faturaId === null ? (
                <p id="fat-ja-importada" tabIndex={-1} className="sr-only">
                  {jaImportada.detail}
                </p>
              ) : (
                <Link ref={linkRef} to={`/faturas/${jaImportada.faturaId}`} className={LINK}>
                  {T.abrirConferencia}
                </Link>
              )}
            </div>
          )}
          {pedeSubstituir && (
            <div className="flex flex-col items-start gap-2">
              <Aviso tom="info">{T.substituirPergunta}</Aviso>
              <button
                ref={substituirRef}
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
      </EstadoConsulta>
    </section>
  );
}
