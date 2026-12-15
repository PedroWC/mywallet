import { CODIGOS, excluirContaSchema } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, LINK } from '../../components/classes';
import { ErroApi } from '../../lib/api';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { formatarMmSs } from '../../lib/formatadores';
import { salvarArquivo } from '../../lib/salvar-arquivo';
import { textos } from '../../lib/textos';
import { useContagemRegressiva } from '../../lib/useContagemRegressiva';
import { useApi, useControleSessao } from '../auth/ProvedorSessao';

const FOCAVEIS = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';
const BOTAO_SECUNDARIO =
  'min-h-11 rounded-md border border-slate-400 px-4 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700';

type Saida = { senha: string };

/** S-20 / HU-27: exportar os próprios dados e excluir a conta (confirmação pela senha). */
export function SecaoMeusDados() {
  const api = useApi();
  const [exportada, setExportada] = useState(false);
  const [erroExportacao, setErroExportacao] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const gatilho = useRef<HTMLButtonElement>(null);

  const exportar = useMutation({
    mutationFn: () => api.baixar('/eu/exportacao'),
    onMutate: () => {
      setExportada(false);
      setErroExportacao(null);
    },
    onSuccess: ({ blob, nomeArquivo }) => {
      salvarArquivo(blob, nomeArquivo ?? textos.conta.nomeArquivoPadrao);
      setExportada(true);
    },
    onError: (e) =>
      setErroExportacao(
        e instanceof ErroApi && e.status === 429 ? textos.conta.exportacaoLimite : mensagemDoErro(e),
      ),
  });

  return (
    <section aria-labelledby="titulo-dados" className="flex flex-col gap-3">
      <h2 id="titulo-dados" className="text-lg font-semibold">
        {textos.conta.titulo}
      </h2>
      <Link to="/mais/configuracoes/importar" className={LINK}>
        {textos.importacao.titulo}
      </Link>
      <div className="flex flex-col items-start gap-2">
        <button
          type="button"
          className={BOTAO_PRIMARIO}
          disabled={exportar.isPending}
          onClick={() => exportar.mutate()}
        >
          {exportar.isPending ? textos.conta.exportando : textos.conta.exportar}
        </button>
        {exportada && <Aviso tom="sucesso">{textos.conta.exportada}</Aviso>}
        {erroExportacao && (
          <>
            <Aviso tom="erro">{erroExportacao}</Aviso>
            <button type="button" className={BOTAO_SECUNDARIO} onClick={() => exportar.mutate()}>
              {textos.estado.tentarDeNovo}
            </button>
          </>
        )}
      </div>
      {excluindo ? (
        <DialogoExcluirConta
          onFechar={() => {
            setExcluindo(false);
            // O diálogo desmonta no próximo commit; o foco volta ao gatilho depois dele.
            setTimeout(() => gatilho.current?.focus(), 0);
          }}
        />
      ) : (
        <div>
          <button ref={gatilho} type="button" className={BOTAO_SECUNDARIO} onClick={() => setExcluindo(true)}>
            {textos.conta.excluir}
          </button>
        </div>
      )}
    </section>
  );
}

function DialogoExcluirConta({ onFechar }: { onFechar(): void }) {
  const api = useApi();
  const sessao = useControleSessao();
  const navigate = useNavigate();
  const idTitulo = useId();
  const ref = useRef<HTMLDivElement>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const { restante, bloqueado, iniciar, prefixo, sufixo } = useContagemRegressiva();
  const {
    register,
    handleSubmit,
    setError,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<Saida>({ resolver: zodResolver(excluirContaSchema) });

  useEffect(() => {
    setFocus('senha');
  }, [setFocus]);

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Escape') {
      e.stopPropagation();
      if (!isSubmitting) onFechar();
      return;
    }
    if (e.key !== 'Tab' || !ref.current) return;
    const itens = [...ref.current.querySelectorAll<HTMLElement>(FOCAVEIS)].filter(
      (el) => !el.hasAttribute('disabled'),
    );
    const primeiro = itens[0];
    const ultimo = itens[itens.length - 1];
    if (!primeiro || !ultimo) return;
    if (e.shiftKey && document.activeElement === primeiro) {
      e.preventDefault();
      ultimo.focus();
    } else if (!e.shiftKey && document.activeElement === ultimo) {
      e.preventDefault();
      primeiro.focus();
    }
  }

  async function excluir(dados: Saida) {
    setMensagem(null);
    try {
      await api.requisitar('/auth/conta/excluir', { metodo: 'POST', corpo: { senha: dados.senha } });
    } catch (e) {
      if (e instanceof ErroApi && e.status === 423) {
        iniciar(e.dados?.segundosRestantes ?? 1);
      } else if (e instanceof ErroApi && e.code === CODIGOS.ULTIMO_ADMIN) {
        setMensagem(textos.admin.ultimoAdmin);
      } else if (aplicarErrosDosCampos(e, setError, ['senha'])) {
        setFocus('senha');
      } else {
        setMensagem(mensagemDoErro(e));
      }
      return;
    }
    // A conta deixou de existir: nada de invalidar nem refazer consultas (receberiam 401).
    // O aviso viaja no state: grava na rota atual, deixa o roteador confirmar e só então encerra
    // a sessão; `RotaProtegida` repassa o aviso ao redirecionar para /entrar. `limpar` já
    // descarta o cache de consultas.
    navigate('.', { replace: true, state: { contaExcluida: true } });
    await new Promise((r) => setTimeout(r, 0));
    sessao.limpar();
  }

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal="true"
      aria-labelledby={idTitulo}
      onKeyDown={aoTeclar}
      className="flex flex-col gap-3 rounded-md border border-red-700 p-3"
    >
      <h3 id={idTitulo} className="text-base font-semibold">
        {textos.conta.tituloExclusao}
      </h3>
      <p>{textos.conta.avisoExclusao}</p>
      <form noValidate onSubmit={handleSubmit(excluir)} className="flex max-w-sm flex-col gap-3">
        {bloqueado ? (
          <Aviso tom="erro">
            {prefixo}
            <span aria-live="off">{formatarMmSs(restante)}</span>
            {sufixo}
          </Aviso>
        ) : (
          mensagem && <Aviso tom="erro">{mensagem}</Aviso>
        )}
        <CampoTexto
          rotulo={textos.conta.senha}
          type="password"
          autoComplete="current-password"
          erro={errors.senha?.message}
          {...register('senha')}
        />
        <div className="flex gap-2">
          <button type="submit" className={BOTAO_PRIMARIO} disabled={bloqueado || isSubmitting}>
            {textos.conta.excluirDefinitivamente}
          </button>
          <button type="button" className={BOTAO_SECUNDARIO} disabled={isSubmitting} onClick={onFechar}>
            {textos.conta.cancelar}
          </button>
        </div>
      </form>
    </div>
  );
}
