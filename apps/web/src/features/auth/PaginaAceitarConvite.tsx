import { aceitarConviteFormSchema, type ConvitePublicoDto, type SessaoDto } from '@extrato/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate, useParams } from 'react-router-dom';
import { Aviso } from '../../components/Aviso';
import { CampoTexto } from '../../components/CampoTexto';
import { BOTAO_PRIMARIO } from '../../components/classes';
import { ErroApi } from '../../lib/api';
import { aplicarErrosDosCampos, mensagemDoErro } from '../../lib/erros';
import { textos } from '../../lib/textos';
import { useApi, useControleSessao } from './ProvedorSessao';

type Saida = { nome: string; senha: string; confirmacao: string };

const ehConviteInvalido = (e: unknown) =>
  e instanceof ErroApi && (e.code === 'CONVITE_INVALIDO' || e.status === 404);

export function PaginaAceitarConvite() {
  const { token = '' } = useParams();
  const api = useApi();
  const sessao = useControleSessao();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [invalido, setInvalido] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Saida>({ resolver: zodResolver(aceitarConviteFormSchema) });

  const convite = useQuery({
    queryKey: ['convite', token],
    queryFn: () =>
      api.requisitar<ConvitePublicoDto>(`/convites/${encodeURIComponent(token)}`, { autenticado: false }),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  async function enviar(dados: Saida) {
    setMensagem(null);
    try {
      const s = await api.requisitar<SessaoDto>(`/convites/${encodeURIComponent(token)}/aceitar`, {
        metodo: 'POST',
        corpo: { nome: dados.nome, senha: dados.senha },
        autenticado: false,
      });
      queryClient.clear();
      sessao.definir(s);
      navigate('/mes', { replace: true });
    } catch (e) {
      if (ehConviteInvalido(e)) setInvalido(true);
      else if (!aplicarErrosDosCampos(e, setError, ['nome', 'senha'])) setMensagem(mensagemDoErro(e));
    }
  }

  let corpo: React.ReactNode;
  if (convite.isPending) {
    corpo = <p role="status">{textos.estado.carregando}</p>;
  } else if (invalido || (convite.isError && ehConviteInvalido(convite.error))) {
    corpo = (
      <div className="mt-4 flex flex-col gap-2">
        <Aviso tom="erro">{textos.auth.conviteInvalido}</Aviso>
        <p>{textos.auth.pecaNovoConvite}</p>
      </div>
    );
  } else if (convite.isError) {
    corpo = (
      <div className="mt-4 flex flex-col gap-2">
        <Aviso tom="erro">{textos.estado.erro}</Aviso>
        <button type="button" className={BOTAO_PRIMARIO} onClick={() => void convite.refetch()}>
          {textos.estado.tentarDeNovo}
        </button>
      </div>
    );
  } else {
    corpo = (
      <form noValidate onSubmit={handleSubmit(enviar)} className="mt-4 flex flex-col gap-4">
        {mensagem && <Aviso tom="erro">{mensagem}</Aviso>}
        <dl>
          <dt className="text-sm font-medium">{textos.auth.email}</dt>
          <dd className="min-h-11 py-2">{convite.data.email}</dd>
        </dl>
        <CampoTexto
          rotulo={textos.auth.nome}
          autoComplete="name"
          erro={errors.nome?.message}
          {...register('nome')}
        />
        <CampoTexto
          rotulo={textos.auth.senha}
          type="password"
          autoComplete="new-password"
          erro={errors.senha?.message}
          {...register('senha')}
        />
        <CampoTexto
          rotulo={textos.auth.confirmacao}
          type="password"
          autoComplete="new-password"
          erro={errors.confirmacao?.message}
          {...register('confirmacao')}
        />
        <button type="submit" className={BOTAO_PRIMARIO} disabled={isSubmitting}>
          {textos.auth.criarConta}
        </button>
      </form>
    );
  }

  return (
    <main className="mx-auto max-w-sm p-4">
      <h1 className="text-xl font-semibold">{textos.paginas.convite}</h1>
      {corpo}
    </main>
  );
}
