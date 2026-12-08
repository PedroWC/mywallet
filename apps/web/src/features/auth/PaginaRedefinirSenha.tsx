import { redefinirSenhaFormSchema } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useParams } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO, LINK } from '../../components/classes';
import { ErroApi } from '../../lib/api';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useApi } from './ProvedorSessao';

type Saida = { novaSenha: string; confirmacao: string };

function LinkInvalido() {
  return (
    <div className="mt-4 flex flex-col gap-2">
      <Aviso tom="erro">{textos.auth.linkInvalido}</Aviso>
      <Link to="/esqueci-senha" className={LINK}>
        {textos.auth.pedirOutroLink}
      </Link>
    </div>
  );
}

export function PaginaRedefinirSenha() {
  const { token = '' } = useParams();
  const api = useApi();
  const [invalido, setInvalido] = useState(false);
  const [concluido, setConcluido] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Saida>({ resolver: zodResolver(redefinirSenhaFormSchema) });

  const validacao = useQuery({
    queryKey: ['redefinicao', token],
    queryFn: async () => {
      await api.requisitar(`/auth/senha/redefinir/${encodeURIComponent(token)}`, { autenticado: false });
      return true;
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  async function enviar(dados: Saida) {
    setMensagem(null);
    try {
      await api.requisitar('/auth/senha/redefinir', {
        metodo: 'POST',
        corpo: { token, novaSenha: dados.novaSenha },
        autenticado: false,
      });
      setConcluido(true);
    } catch (e) {
      if (e instanceof ErroApi && e.code === 'LINK_INVALIDO') setInvalido(true);
      else if (!aplicarErrosDosCampos(e, setError, ['novaSenha'])) setMensagem(mensagemDoErro(e));
    }
  }

  let corpo: React.ReactNode;
  if (validacao.isPending) {
    corpo = <p role="status">{textos.estado.carregando}</p>;
  } else if (
    invalido ||
    (validacao.isError &&
      validacao.error instanceof ErroApi &&
      validacao.error.status < 500 &&
      validacao.error.status > 0)
  ) {
    corpo = <LinkInvalido />;
  } else if (validacao.isError) {
    corpo = (
      <div className="mt-4 flex flex-col gap-2">
        <Aviso tom="erro">{textos.estado.erro}</Aviso>
        <button type="button" className={BOTAO_PRIMARIO} onClick={() => void validacao.refetch()}>
          {textos.estado.tentarDeNovo}
        </button>
      </div>
    );
  } else if (concluido) {
    corpo = (
      <div className="mt-4 flex flex-col gap-2">
        <Aviso tom="sucesso">{textos.auth.senhaRedefinida}</Aviso>
        <Link to="/entrar" className={LINK}>
          {textos.auth.entrar}
        </Link>
      </div>
    );
  } else {
    corpo = (
      <form noValidate onSubmit={handleSubmit(enviar)} className="mt-4 flex flex-col gap-4">
        {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
        <CampoTexto
          rotulo={textos.auth.novaSenha}
          type="password"
          autoComplete="new-password"
          erro={errors.novaSenha?.message}
          {...register('novaSenha')}
        />
        <CampoTexto
          rotulo={textos.auth.confirmacao}
          type="password"
          autoComplete="new-password"
          erro={errors.confirmacao?.message}
          {...register('confirmacao')}
        />
        <button type="submit" className={BOTAO_PRIMARIO} disabled={isSubmitting}>
          {textos.paginas.redefinirSenha}
        </button>
      </form>
    );
  }

  return (
    <main className="mx-auto max-w-sm p-4">
      <h1 className="text-xl font-semibold">{textos.paginas.redefinirSenha}</h1>
      {corpo}
    </main>
  );
}
