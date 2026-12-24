import { loginEntradaSchema, type SessaoDto } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, LINK } from '../../components/classes';
import { ErroApi } from '../../lib/api';
import { formatarMmSs } from '../../lib/formatadores';
import { textos } from '../../lib/textos';
import { useContagemRegressiva } from '../../lib/useContagemRegressiva';
import { useEstadoCadastro } from '../cadastro/api';
import { LinksLegais } from '../cadastro/LinksLegais';
import { usePlanosPublicos } from '../plano/api';
import { useApi, useControleSessao, useSessao } from './ProvedorSessao';

type Saida = { email: string; senha: string };

export function PaginaEntrar() {
  const api = useApi();
  const sessao = useControleSessao();
  const queryClient = useQueryClient();
  const estado = useSessao();
  const motivoContaExcluida = estado.status === 'anonimo' && estado.motivo === 'conta-excluida';
  // HU-27 #2: o aviso é consumido uma vez; fica nesta tela, mas não volta ao navegar entre telas anônimas.
  const [contaExcluida, setContaExcluida] = useState(false);
  useEffect(() => {
    if (!motivoContaExcluida) return;
    setContaExcluida(true);
    sessao.descartarMotivo();
  }, [motivoContaExcluida, sessao]);
  // Sem resposta (offline, erro), a entrada segue igual, só sem o atalho.
  const cadastro = useEstadoCadastro().data;
  const comVenda = usePlanosPublicos().data?.vendaAtiva === true;
  const [mensagem, setMensagem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<Saida>({ resolver: zodResolver(loginEntradaSchema) });

  const { restante, bloqueado, iniciar, prefixo, sufixo } = useContagemRegressiva();

  async function enviar(dados: Saida) {
    setMensagem(null);
    try {
      const s = await api.requisitar<SessaoDto>('/auth/login', {
        metodo: 'POST',
        corpo: dados,
        autenticado: false,
      });
      // RotaPublica leva ao destino validado (state.de) ou a /mes.
      queryClient.clear();
      sessao.definir(s);
    } catch (e) {
      if (e instanceof ErroApi && e.status === 423) {
        iniciar(e.dados?.segundosRestantes ?? 1);
      } else if (e instanceof ErroApi && e.status === 403 && e.code === 'CONTA_SUSPENSA') {
        setMensagem(textos.auth.contaSuspensa);
      } else if (e instanceof ErroApi && e.status === 429) {
        setMensagem(textos.auth.muitasRequisicoes);
      } else if (e instanceof ErroApi && e.status === 401) {
        setMensagem(textos.auth.credenciaisInvalidas);
      } else {
        setMensagem(textos.estado.erro);
      }
    }
  }

  return (
    <main className="mx-auto min-h-dvh max-w-sm bg-fundo p-4">
      <p className="pt-8 text-3xl font-bold text-texto">{textos.marca}</p>
      <h1 className="mt-6">{textos.paginas.entrar}</h1>
      {contaExcluida && (
        <div className="mt-4">
          <Aviso tom="sucesso">{textos.conta.excluida}</Aviso>
        </div>
      )}
      <form noValidate onSubmit={handleSubmit(enviar)} className="mt-4 flex flex-col gap-4">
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
          rotulo={textos.auth.email}
          type="email"
          autoComplete="username"
          inputMode="email"
          erro={errors.email?.message}
          {...register('email')}
        />
        <CampoTexto
          rotulo={textos.auth.senha}
          type="password"
          autoComplete="current-password"
          erro={errors.senha?.message}
          {...register('senha')}
        />
        <button type="submit" className={BOTAO_PRIMARIO} disabled={bloqueado || isSubmitting}>
          {textos.auth.entrar}
        </button>
        <Link to="/esqueci-senha" className={LINK}>
          {textos.auth.esqueci}
        </Link>
        {cadastro && cadastro.modo !== 'FECHADO' && (
          <Link to="/cadastro" className={LINK}>
            {cadastro.modo === 'ABERTO' ? textos.auth.criarConta : textos.cadastro.entrarNaLista}
          </Link>
        )}
        {comVenda && (
          <Link to="/planos" className={LINK}>
            {textos.planos.ver}
          </Link>
        )}
      </form>
      {cadastro?.versoes && (
        <footer className="mt-8 text-sm">
          <LinksLegais />
        </footer>
      )}
    </main>
  );
}
